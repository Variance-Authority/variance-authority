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
//! What each decision opens is in `walk_decisions.rs`, how a region is
//! named — its step label, its scope, and the name it takes from where it is
//! written — is in `walk_names.rs`, and what a function's entry opens and hands
//! over is in `walk_entry.rs`.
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
//! ## Code left out by a comment
//!
//! A statement in a segment `left_out.rs` read is walked as any other, so every
//! step and anonymous function after it keeps its number, and what it pushed is
//! dropped: its text is the enclosing region's. A decision in a segment is
//! followed by its continuation after the segment, not inside it.
//!
//! ## Offsets
//!
//! Offsets are UTF-8 bytes throughout. Every offset is a node boundary, so the
//! mapping to the JavaScript side's UTF-16 offsets is monotone and every
//! comparison made here in bytes answers the same there.

use std::collections::HashMap;
use std::fmt::Write;

use oxc_ast::ast::*;
use oxc_ast_visit::{walk, Visit};
use oxc_span::GetSpan;
use oxc_syntax::scope::ScopeFlags;

use crate::unprobed::Unprobed;

#[path = "walk_block.rs"]
mod block;
#[path = "walk_capture.rs"]
pub mod capture;
#[path = "walk_decisions.rs"]
mod decisions;
#[path = "walk_entry.rs"]
mod entry;
#[path = "walk_guarded.rs"]
pub mod guarded;
#[path = "walk_hoisted.rs"]
mod hoisted;
#[path = "walk_reads.rs"]
pub(crate) mod reads;
#[path = "walk_names.rs"]
mod names;
#[path = "walk_params.rs"]
mod params;

pub use block::{Block, Edit, Guard, Kind};
use names::Scope;

/// What a function's region is laid over.
#[derive(Clone, Copy)]
enum Body<'b, 'a> {
    None,
    Block(&'b FunctionBody<'a>),
    Expression(&'b Expression<'a>),
}

pub struct Walker<'p> {
    entries: bool,
    /// The functions of this text that get no probes.
    pub(crate) unprobed: Unprobed,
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
    /// Each guard's subject that no parameter holds, by span, with the region it is noted under and its site, the
    /// name and the authored line: `walk_capture.rs`' `passing`.
    passing: HashMap<(u32, u32), (u32, String)>,
    /// Every site a subject passes through for.
    pub(crate) sites: std::collections::HashSet<String>,
    /// The sites the authored text's own walk passes through, when this text is a transform of it: a subject a
    /// compiler wrote, or one the authored text holds in a parameter, is at no guard the reader finds, so nothing
    /// passes through for it.
    pub authored: Option<std::collections::HashSet<String>>,
    /// What a guard's subject needs to pass through the tap: none for a walk that only cuts regions.
    through: Option<reads::Through<'p>>,
    /// The authored regions each region of this text fires, when the text is a
    /// project's transform of the file the regions were cut from: `fires.rs`.
    pub fires: Option<crate::fires::Fires>,
    /// The parts of every class body that run nothing: its braces, and each field with no value and no computed key.
    /// A compiler maps the field it writes for a parameter property into the constructor, which defining a class does
    /// not call, so `place` takes none of them as evidence.
    pub(crate) idle: Vec<(u32, u32)>,
}

impl<'p> Walker<'p> {
    pub(crate) fn new(entries: bool, unprobed: Unprobed, through: Option<reads::Through<'p>>) -> Self {
        Self {
            entries,
            unprobed,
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
            passing: HashMap::new(),
            through,
            authored: None,
            sites: std::collections::HashSet::new(),
            fires: None,
            idle: Vec::new(),
        }
    }

    pub fn open(&mut self, kind: Kind, path: &str, start: u32, end: u32, owner: Option<u32>) -> u32 {
        let ordinal = self.blocks.len() as u32;
        let name = self.scope().names.name.clone();
        self.blocks.push(Block { kind, declaration_probe: false, owner, name, path: path.to_string(), start, end, guard: None });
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
        // The last decision's label, and the segment it stands in, until a statement outside that segment follows.
        let mut decided: Option<(String, Option<(u32, u32)>)> = None;
        let mut before = 0;
        for statement in statements {
            let start = statement.span().start;
            let segment = self.unprobed.left.of(start);
            if let Some((label, _)) = decided.take_if(|(_, within)| within.is_none() || *within != segment) {
                let last = statements.last().expect("a statement implies a last").span().end;
                // In front of the comment that opens a segment, where one stands between the two statements.
                let start = segment.map_or(start, |(opened, _)| if opened < before { start } else { opened });
                let ordinal = self.at(path, current, |w| {
                    w.open(Kind::Continuation, &format!("{label}/after"), start, last, Some(current))
                });
                self.hit(start, ordinal);
                current = ordinal;
            }
            if let (Some(slot), Some(span), true) = (slot, self.declaration(statement), cased || current != owner) {
                self.declared = Some(hoisted::Declared { span, slot });
            }
            before = statement.span().end;
            // A function declared in a segment opens nothing but the region it is hoisted with.
            let quiet = segment.is_some() && self.declaration(statement).is_none();
            let decision = self.at(path, current, |w| if quiet { w.quietly(statement) } else { w.statement(statement) });
            self.declared = None;
            if let Some(label) = decision {
                decided = Some((label, segment));
            }
        }
    }

    /// Walk a statement a comment leaves out: its steps and names are taken, and everything it pushed is dropped.
    fn quietly(&mut self, statement: &Statement) -> Option<String> {
        let (blocks, edits, texts) = (self.blocks.len(), self.edits.len(), self.texts.len());
        // A region dropped after has no row in what each region fires.
        let fires = self.fires.take();
        let decision = self.statement(statement);
        self.fires = fires;
        self.blocks.truncate(blocks);
        self.edits.truncate(edits);
        self.texts.truncate(texts);
        decision
    }

    /// `visit` for a statement: the decision label, or nothing.
    fn statement(&mut self, statement: &Statement) -> Option<String> {
        match statement {
            Statement::IfStatement(it) if !self.entries => Some(self.branch(it)),
            Statement::SwitchStatement(it) if !self.entries => Some(self.switched(it)),
            Statement::TryStatement(it) => self.guarded(it),
            Statement::ForOfStatement(_) => self.looped(statement),
            Statement::ForStatement(_)
            | Statement::ForInStatement(_)
            | Statement::WhileStatement(_)
            | Statement::DoWhileStatement(_)
                if !self.entries =>
            {
                self.looped(statement)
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
}

impl<'a> Visit<'a> for Walker<'_> {
    fn visit_statement(&mut self, it: &Statement<'a>) {
        self.statement(it);
    }

    /// A guard's subject no parameter holds passes through the tap, wrapped whole, so it is evaluated once, where it stood.
    fn visit_expression(&mut self, it: &Expression<'a>) {
        let span = it.span();
        let Some((region, site)) = self.passing.remove(&(span.start, span.end)) else {
            return walk::walk_expression(self, it);
        };
        let open = capture::passing(region, &site);
        let space = if self.through.as_ref().is_some_and(|it| it.touches_a_keyword(span.start)) { " " } else { "" };
        self.push(span.start, format_args!("{space}{open}"));
        walk::walk_expression(self, it);
        self.push(span.end, format_args!(")"));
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

    fn visit_return_statement(&mut self, it: &ReturnStatement<'a>) {
        match &it.argument {
            Some(argument) => self.result(Some(argument), '<'),
            None => {
                let scope = self.scope();
                if let Some(region) = scope.result.filter(|_| !scope.unrecorded) {
                    // Keep the marker and return together when the return is the sole statement of an arm.
                    self.push(it.span.start, format_args!("{{{};", capture::exit(region)));
                    self.push(it.span.end, format_args!("}}"));
                }
            }
        }
    }

    fn visit_throw_statement(&mut self, it: &ThrowStatement<'a>) {
        self.result(Some(&it.argument), '!');
    }

    fn visit_function(&mut self, it: &Function<'a>, flags: ScopeFlags) {
        match it.r#type {
            FunctionType::FunctionDeclaration | FunctionType::FunctionExpression => {
                let own = it.id.as_ref().map(|id| id.name.to_string());
                let body = it.body.as_deref().map_or(Body::None, Body::Block);
                self.entered(it.span, own, &it.params, body, false, it.generator, it.r#async);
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
        self.entered(it.span, None, &it.params, body, true, false, it.r#async);
    }

    fn visit_class(&mut self, it: &Class<'a>) {
        let hint = self.hint.take();
        self.named(it.id.as_ref().map(|id| id.name.to_string()).or(hint));
        walk::walk_class(self, it);
        self.scopes.pop();
    }

    fn visit_class_body(&mut self, it: &ClassBody<'a>) {
        let mut from = it.span.start;
        for element in &it.body {
            let decorators = match element {
                ClassElement::PropertyDefinition(field) if field.value.is_none() && !field.computed => Some(&field.decorators),
                ClassElement::AccessorProperty(field) if field.value.is_none() && !field.computed => Some(&field.decorators),
                _ => None,
            };
            let runs = match decorators {
                Some(decorators) => decorators.first().zip(decorators.last()).map(|(first, last)| (first.span.start, last.span.end)),
                None => Some((element.span().start, element.span().end)),
            };
            if let Some((start, end)) = runs {
                self.idle.push((from, start));
                from = end;
            }
        }
        self.idle.push((from, it.span.end));
        walk::walk_class_body(self, it);
    }

    fn visit_variable_declarator(&mut self, it: &VariableDeclarator<'a>) {
        self.visit_binding_pattern(&it.id);
        if let Some(init) = &it.init {
            self.bind(&it.id, init);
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
