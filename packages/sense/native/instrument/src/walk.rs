//! The walk that decides where a probe goes, and what the region behind it is called.
//!
//! Two questions, one descent, because neither can be answered without the other's
//! state: `if#1/then` is numbered within the path that contains it and against the
//! scope that opened it, and both are only known while standing in them. The rule
//! this applies — one arrival condition per region — and the vocabulary it produces
//! are in `src/instrument/spliced.ts`. This is the only walk: every recording's
//! block identities are what it answers, and `spliced.test.ts` holds it to the
//! answers committed in `src/instrument/__fixtures__/spliced-golden.ts`.
//!
//! Order is the whole contract. A block's ordinal is the order it was opened in,
//! an anonymous function's number is the order its scope saw it, and two
//! insertions at one offset land in the order they were pushed, so a traversal
//! that visits the same nodes in another order is a different recording, not a
//! faster one.
//!
//! What each decision opens is in `walk_decisions.rs`, and how a region is
//! named — its step label, its scope, and the name it takes from where it is
//! written — is in `walk_names.rs`.
//!
//! ## Nothing is re-printed
//!
//! Every emission is an insertion at an offset in the original source. A region
//! whose body is already a block gets one splice after its `{`; a bare statement
//! body is wrapped in `{`…`}`, which is also what removes the dangling-`else`
//! hazard — a synthesized `else` can never rebind, because by the time it is
//! appended the `if` it follows always has a braced consequent.
//!
//! Closing insertions are pushed **after** the subtree is walked, so a stable sort
//! by offset puts an inner `}` in front of an outer one. `if (a) if (b) x();` grows
//! two synthesized `else` clauses at the same offset and they nest correctly for
//! that reason alone.
//!
//! ## The entries walk
//!
//! The same descent with every decision declined: an `if`, a `switch`, a `try`,
//! a loop and an `await` are stepped through as the plain statements around them
//! are, and only a module and a function open a region. What remains is the set
//! of places control can *arrive from outside* — a module evaluating, a function
//! being called — which is the whole of what a run needs to say which functions
//! ran and whether any of them ran before its first test did. Numbering, naming,
//! ownership and digests are the ordinary walk's, computed over the regions that
//! are left, so a function keeps the address it has under the full walk.
//!
//! ## Functions that leave the realm
//!
//! A function the module hands to a page as text — `crossing.rs` finds them
//! before the descent starts — is entered for its name and left at once: it
//! takes its anonymous number, so every function after it keeps its address,
//! and opens no region, so its text is the enclosing region's and carries no
//! probe into a realm that has no `__va`.
//!
//! A declaration is the exception to the enclosing region. It is hoisted: it
//! exists from the moment its block is entered, and can be handed over before
//! a branch that leaves, so its text, written after that branch, is in a
//! continuation the test that left never reached. Such a declaration opens the
//! region it would have as a function, owned by the region its block is
//! entered with and probed where the block's statements start, ahead of
//! anything that can leave. Nothing is placed in its text. Every case of a
//! `switch` is one block, so a declaration under any case is charged to the
//! region the `switch` is reached in, and probed in its discriminant.
//!
//! ## Offsets
//!
//! Offsets are UTF-8 bytes throughout. Every offset is a node boundary, so the
//! mapping to the JavaScript side's UTF-16 offsets is monotone and every
//! comparison made here in bytes answers the same there.

use std::collections::{HashMap, HashSet};
use std::fmt::Write;

use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_span::{GetSpan, Span};
use oxc_syntax::scope::ScopeFlags;

#[path = "walk_block.rs"]
mod block;
#[path = "walk_capture.rs"]
pub mod capture;
#[path = "walk_decisions.rs"]
mod decisions;
#[path = "walk_guarded.rs"]
pub mod guarded;
#[path = "walk_hoisted.rs"]
mod hoisted;
#[path = "walk_names.rs"]
mod names;
#[path = "walk_params.rs"]
mod params;

pub use block::{Block, Edit, Guard, Kind};

/// What a function's region is laid over.
#[derive(Clone, Copy)]
enum Body<'b, 'a> {
    None,
    Block(&'b FunctionBody<'a>),
    Expression(&'b Expression<'a>),
}

struct Scope {
    name: String,
    counts: HashMap<String, u32>,
    anon: u32,
}

impl Scope {
    fn new(name: String) -> Self {
        Self { name, counts: HashMap::new(), anon: 0 }
    }
}

pub struct Walker {
    entries: bool,
    /// The functions whose text leaves this realm, by span: `crossing.rs`.
    crossing: HashSet<(u32, u32)>,
    pub blocks: Vec<Block>,
    pub edits: Vec<Edit>,
    pub texts: String,
    scopes: Vec<Scope>,
    path: String,
    owner: u32,
    hint: Option<String>,
    /// The name a variable declaration binds the function or arrow it starts with to, by where that function starts.
    bound: Option<(u32, String)>,
    /// The crossing declaration the statement being walked is, when control can skip its text.
    declared: Option<hoisted::Declared>,
    /// The slot a `switch` hands the case it walks next: every case is its block.
    cased: Option<hoisted::Slot>,
    /// The locals a function's guards test what a call returned into, by where their declaration ends, with the
    /// function's region: `walk_capture.rs`' `returned`.
    returning: HashMap<u32, (u32, Vec<String>)>,
    /// The authored regions each region of this text fires, when the text is a
    /// project's transform of the file the regions were cut from: `fires.rs`.
    pub fires: Option<crate::fires::Fires>,
}

impl Walker {
    pub fn new(entries: bool, crossing: HashSet<(u32, u32)>) -> Self {
        Self {
            entries,
            crossing,
            blocks: Vec::new(),
            edits: Vec::new(),
            texts: String::new(),
            scopes: vec![Scope::new(String::new())],
            path: String::new(),
            owner: 0,
            hint: None,
            bound: None,
            declared: None,
            cased: None,
            returning: HashMap::new(),
            fires: None,
        }
    }

    pub fn open(&mut self, kind: Kind, path: &str, start: u32, end: u32, owner: Option<u32>) -> u32 {
        let ordinal = self.blocks.len() as u32;
        let name = self.scope().name.clone();
        self.blocks.push(Block { kind, owner, name, path: path.to_string(), start, end, guard: None });
        ordinal
    }

    fn scope(&mut self) -> &mut Scope {
        self.scopes.last_mut().expect("the module scope is never popped")
    }

    fn push(&mut self, at: u32, text: std::fmt::Arguments) {
        let from = self.texts.len() as u32;
        let _ = self.texts.write_fmt(text);
        self.edits.push(Edit { at, from, to: self.texts.len() as u32 });
    }

    fn hit(&mut self, at: u32, ordinal: u32) {
        let probe = self.probe(ordinal);
        self.push(at, format_args!("{probe};"));
    }

    /// Run `f` standing at `path` under `owner`, and put both back after.
    fn at<R>(&mut self, path: &str, owner: u32, f: impl FnOnce(&mut Self) -> R) -> R {
        let outer_path = std::mem::replace(&mut self.path, path.to_string());
        let outer_owner = std::mem::replace(&mut self.owner, owner);
        let out = f(self);
        self.path = outer_path;
        self.owner = outer_owner;
        out
    }

    pub fn list(&mut self, statements: &[Statement], path: &str, owner: u32) {
        // A case's declarations are its switch's, whatever precedes them.
        let (slot, cased) = match self.cased.take() {
            Some(slot) => (Some(slot), true),
            None => (self.slot(statements, owner), false),
        };
        let mut current = owner;
        for (index, statement) in statements.iter().enumerate() {
            if let (Some(slot), Some(span), true) = (slot, self.declaration(statement), cased || current != owner) {
                self.declared = Some(hoisted::Declared { span, slot });
            }
            let decision = self.at(path, current, |w| w.statement(statement));
            self.declared = None;
            if let (Statement::VariableDeclaration(_), Some((region, names))) = (statement, self.returning.remove(&statement.span().end)) {
                for name in names {
                    let call = capture::returned(region, &name);
                    self.push(statement.span().end, format_args!(";{call}"));
                }
                self.push(statement.span().end, format_args!(";"));
            }
            let (Some(label), Some(next)) = (decision, statements.get(index + 1)) else {
                continue;
            };
            let last = statements.last().expect("a next statement implies a last").span().end;
            let start = next.span().start;
            let ordinal = self.at(path, current, |w| {
                w.open(Kind::Continuation, &format!("{label}/after"), start, last, Some(current))
            });
            self.hit(start, ordinal);
            current = ordinal;
        }
    }

    /// `visit` for a statement: the decision label, or nothing.
    fn statement(&mut self, statement: &Statement) -> Option<String> {
        match statement {
            Statement::IfStatement(it) if !self.entries => Some(self.branch(it)),
            Statement::SwitchStatement(it) if !self.entries => Some(self.switched(it)),
            Statement::TryStatement(it) if !self.entries => Some(self.guarded(it)),
            Statement::ForStatement(_)
            | Statement::ForInStatement(_)
            | Statement::ForOfStatement(_)
            | Statement::WhileStatement(_)
            | Statement::DoWhileStatement(_)
                if !self.entries =>
            {
                Some(self.looped(statement))
            }
            Statement::LabeledStatement(it) => self.statement(&it.body),
            _ => {
                walk::walk_statement(self, statement);
                None
            }
        }
    }

    /// The region head: returns the ordinal and, for a bare statement, the closer's offset.
    fn enter(&mut self, span: (u32, u32), block: bool, kind: Kind, path: &str) -> (u32, Option<u32>) {
        let owner = self.owner;
        let ordinal = self.open(kind, path, span.0, span.1, Some(owner));
        if block {
            self.hit(span.0 + 1, ordinal);
            return (ordinal, None);
        }
        let probe = self.probe(ordinal);
        self.push(span.0, format_args!("{{{probe};"));
        (ordinal, Some(span.1))
    }

    fn close(&mut self, closer: Option<u32>) {
        if let Some(at) = closer {
            self.push(at, format_args!("}}"));
        }
    }

    /// A statement that becomes a region: entered, visited inside it, closed. Returns its ordinal.
    fn region(&mut self, body: &Statement, kind: Kind, path: &str) -> u32 {
        let span = body.span();
        let block = matches!(body, Statement::BlockStatement(_));
        let (ordinal, closer) = self.enter((span.start, span.end), block, kind, path);
        self.at(path, ordinal, |w| w.statement(body));
        self.close(closer);
        ordinal
    }

    /// A function: a new name scope, a fresh path, and a region from its parameters to its end.
    ///
    /// A parameter is the function's, not the scope's that declares it: its
    /// default is evaluated on every call, and a parameter added to read in the
    /// body changes what the function does and nothing its declarer does. So the
    /// region opens before the parameters are walked, and a function in a default
    /// value is owned by the function whose parameter it is. The probe stands in
    /// the body, unless binding a parameter can throw: then it stands in front of
    /// that parameter, by the rewrite `walk_params.rs` describes, because a
    /// call that throws while binding has arrived.
    ///
    /// A function whose text leaves this realm holds nothing: its text, nested
    /// functions and all, is the enclosing region's, unless it is a declaration
    /// in a continuation or a case, which opens a region with nothing in it. It still
    /// takes its name, so every other function keeps the address it would have.
    fn entered(&mut self, span: Span, own: Option<String>, params: &FormalParameters, body: Body, arrow: bool, generator: bool) {
        let hint = self.hint.take();
        let bound = self.bound.take_if(|(start, _)| *start == span.start).map(|(_, name)| name);
        // The binding a call reaches the function by, unless its body declares the name again.
        let reached = own.clone().or(bound).filter(|name| !redeclares(&body, name));
        self.named(own.or(hint));
        let end = match body {
            // A TypeScript overload signature or an `abstract` method has no body at all.
            Body::None => None,
            Body::Block(body) => Some(body.span.end),
            Body::Expression(expression) => Some(expression.span().end),
        };
        if self.crossing.contains(&(span.start, span.end)) {
            if let (Some(declared), Some(end)) = (self.declared.take_if(|it| it.span == (span.start, span.end)), end) {
                self.hoisted(declared.slot, params.span.start, end);
            }
            self.scopes.pop();
            return;
        }
        let owner = self.owner;

        let Some(end) = end else {
            self.at("", owner, |w| w.visit_formal_parameters(params));
            self.scopes.pop();
            return;
        };

        let entry = self.at("", owner, |w| w.open(Kind::Function, "entry", params.span.start, end, Some(owner)));
        let (block, expression) = match body {
            Body::Block(body) => (Some(body), None),
            Body::Expression(expression) => (None, Some(expression)),
            Body::None => (None, None),
        };
        // One number says the probe and what is handed over are one function's.
        let fired = self.hands(entry);
        let hands = fired.filter(|_| !generator);
        let returns = hands.map_or_else(Vec::new, |_| guarded::returns(params, block));
        let marks = !returns.is_empty();
        for (end, name) in returns {
            self.returning.entry(end).or_insert_with(|| (hands.unwrap_or(entry), Vec::new())).1.push(name);
        }
        // A probe moved in front of the parameters marks the step there, before a default's calls are taped.
        let probe = self.probe(entry);
        let marked = match hands {
            Some(region) if marks => format!("{probe},{}", capture::mark(region)),
            _ => probe,
        };
        let plan = params::plan(params, &marked, arrow);
        let handed = hands.and_then(|region| {
            capture::call(region, &capture::parameters(params), &guarded::paths(params, block, expression), marks && plan.is_none(), reached.as_deref())
        });
        self.at("", entry, |w| {
            for (at, text) in plan.iter().flat_map(|plan| &plan.before) {
                w.push(*at, format_args!("{text}"));
            }
            w.visit_formal_parameters(params);
            if let Some(plan) = &plan {
                w.push(plan.close, format_args!("}}"));
            }
            let body_probe = plan.is_none();
            match body {
                Body::None => {}
                Body::Block(body) => {
                    if body_probe {
                        w.hit(body.span.start + 1, entry);
                    }
                    // After the body's directives, so `"use strict"` stays one;
                    // the `;` ends a directive written without its own.
                    match (&handed, body.directives.last()) {
                        (Some(handed), None) => w.push(body.span.start + 1, format_args!("{handed};")),
                        (Some(handed), Some(last)) => w.push(last.span.end, format_args!(";{handed};")),
                        (None, _) => {}
                    }
                    w.list(&body.statements, "", entry);
                }
                Body::Expression(expression) if !body_probe && handed.is_none() => w.visit_expression(expression),
                Body::Expression(expression) => {
                    // `(n) => n * 2` becomes `(n) => (probe, handed, n * 2)`.
                    let span = expression.span();
                    let probe = if body_probe { format!("{},", w.probe(entry)) } else { String::new() };
                    let handed = handed.as_ref().map_or(String::new(), |handed| format!("{handed},"));
                    w.push(span.start, format_args!("({probe}{handed}"));
                    w.visit_expression(expression);
                    w.push(span.end, format_args!(")"));
                }
            }
        });

        self.scopes.pop();
    }
}

impl<'a> Visit<'a> for Walker {
    fn visit_statement(&mut self, it: &Statement<'a>) {
        self.statement(it);
    }

    fn visit_block_statement(&mut self, it: &BlockStatement<'a>) {
        let (path, owner) = (self.path.clone(), self.owner);
        self.list(&it.body, &path, owner);
    }

    fn visit_static_block(&mut self, it: &StaticBlock<'a>) {
        let (path, owner) = (self.path.clone(), self.owner);
        self.list(&it.body, &path, owner);
    }

    /// Execution came back: wrapped, so the awaited value survives.
    fn visit_await_expression(&mut self, it: &AwaitExpression<'a>) {
        if self.entries {
            return walk::walk_await_expression(self, it);
        }
        let label = self.step("await");
        let owner = self.owner;
        let ordinal = self.open(Kind::Resume, &label, it.span.start, it.span.end, Some(owner));
        let (open, close) = self.resume(ordinal);
        self.push(it.span.start, format_args!("{open}"));
        walk::walk_await_expression(self, it);
        self.push(it.span.end, format_args!("{close}"));
    }

    fn visit_function(&mut self, it: &Function<'a>, flags: ScopeFlags) {
        match it.r#type {
            FunctionType::FunctionDeclaration | FunctionType::FunctionExpression => {
                let own = it.id.as_ref().map(|id| id.name.to_string());
                let body = it.body.as_deref().map_or(Body::None, Body::Block);
                self.entered(it.span, own, &it.params, body, false, it.generator);
            }
            // An overload signature or an `abstract` method opens nothing.
            _ => {
                self.hint = None;
                walk::walk_function(self, it, flags);
            }
        }
    }

    fn visit_arrow_function_expression(&mut self, it: &ArrowFunctionExpression<'a>) {
        let body = match &it.body {
            ArrowFunctionBody::FunctionBody(body) => Body::Block(body),
            expression => Body::Expression(expression.to_expression()),
        };
        self.entered(it.span, None, &it.params, body, true, false);
    }

    fn visit_class(&mut self, it: &Class<'a>) {
        let hint = self.hint.take();
        self.named(it.id.as_ref().map(|id| id.name.to_string()).or(hint));
        walk::walk_class(self, it);
        self.scopes.pop();
    }

    fn visit_variable_declarator(&mut self, it: &VariableDeclarator<'a>) {
        self.visit_binding_pattern(&it.id);
        if let Some(init) = &it.init {
            if let (BindingPattern::BindingIdentifier(id), Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_)) = (&it.id, init) {
                self.bound = Some((init.span().start, id.name.to_string()));
            }
            self.hint_for(init, |_| match &it.id {
                BindingPattern::BindingIdentifier(id) => Some(id.name.to_string()),
                _ => None,
            });
            self.visit_expression(init);
        }
    }

    fn visit_object_property(&mut self, it: &ObjectProperty<'a>) {
        self.visit_property_key(&it.key);
        self.hint_for(&it.value, |w| w.name_of_key(&it.key));
        self.visit_expression(&it.value);
    }

    fn visit_property_definition(&mut self, it: &PropertyDefinition<'a>) {
        self.visit_decorators(&it.decorators);
        self.visit_property_key(&it.key);
        if let Some(value) = &it.value {
            if it.r#type == PropertyDefinitionType::PropertyDefinition {
                self.hint_for(value, |w| w.name_of_key(&it.key));
            }
            self.visit_expression(value);
        }
    }

    fn visit_method_definition(&mut self, it: &MethodDefinition<'a>) {
        self.visit_decorators(&it.decorators);
        self.visit_property_key(&it.key);
        if it.r#type == MethodDefinitionType::MethodDefinition {
            self.hint = self.name_of_key(&it.key);
        }
        self.visit_function(&it.value, ScopeFlags::empty());
    }

    fn visit_assignment_expression(&mut self, it: &AssignmentExpression<'a>) {
        self.visit_assignment_target(&it.left);
        self.hint_for(&it.right, |w| w.name_of_target(&it.left));
        self.visit_expression(&it.right);
    }

    fn visit_call_expression(&mut self, it: &CallExpression<'a>) {
        self.arguments(&it.callee, &it.arguments);
    }

    fn visit_new_expression(&mut self, it: &NewExpression<'a>) {
        self.arguments(&it.callee, &it.arguments);
    }

    // Type positions hold no executable code, and walking them is pure cost.
    fn visit_ts_type_annotation(&mut self, _: &TSTypeAnnotation<'a>) {}
    fn visit_ts_type(&mut self, _: &TSType<'a>) {}
    fn visit_ts_type_parameter_declaration(&mut self, _: &TSTypeParameterDeclaration<'a>) {}
    fn visit_ts_type_parameter_instantiation(&mut self, _: &TSTypeParameterInstantiation<'a>) {}
    fn visit_ts_class_implements(&mut self, _: &TSClassImplements<'a>) {}
    fn visit_ts_type_alias_declaration(&mut self, _: &TSTypeAliasDeclaration<'a>) {}
    fn visit_ts_interface_declaration(&mut self, _: &TSInterfaceDeclaration<'a>) {}
    fn visit_ts_this_parameter(&mut self, _: &TSThisParameter<'a>) {}
}

/// Whether a function's body declares `name` at its top: read at the body's start, the name would be that declaration's,
/// and a `let`, `const` or `class` one would throw in its dead zone.
fn redeclares(body: &Body, name: &str) -> bool {
    let Body::Block(body) = body else { return false };
    body.statements.iter().any(|statement| match statement {
        Statement::VariableDeclaration(it) => it.declarations.iter().any(|it| it.id.get_binding_identifiers().iter().any(|id| id.name == name)),
        Statement::FunctionDeclaration(it) => it.id.as_ref().is_some_and(|id| id.name == name),
        Statement::ClassDeclaration(it) => it.id.as_ref().is_some_and(|id| id.name == name),
        _ => false,
    })
}
