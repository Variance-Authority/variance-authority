//! What a function's entry opens: a name scope, a region from its parameters to
//! its end, the probe that marks it and what it hands the story.
//!
//! ## Functions that leave the realm, or that a comment leaves out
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
//! A function in a segment `left_out.rs` read is the same case: probes are
//! kept out of its text because the author asked, and its text is still
//! somebody's.

use oxc_ast::ast::*;
use oxc_ast_visit::Visit;
use oxc_span::{GetSpan, Span};

use super::{capture, params, Body, Kind, Walker};
use crate::unprobed::Passes;

impl Walker<'_> {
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
    pub(super) fn entered(&mut self, span: Span, own: Option<String>, params: &FormalParameters, body: Body, arrow: bool, generator: bool, asynchronous: bool) {
        let hint = self.hint.take();
        let reached = self.reached(span.start, own.clone(), &body);
        self.named(own.or(hint));
        let end = match body {
            // A TypeScript overload signature or an `abstract` method has no body at all.
            Body::None => None,
            Body::Block(body) => Some(body.span.end),
            Body::Expression(expression) => Some(expression.span().end),
        };
        if self.unprobed.function((span.start, span.end)) {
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
        let hands = self.hands(entry).filter(|_| !generator);
        let scope = self.scope();
        // A callback named by a hint, `f/map.arg0`, hands its value back under that name; one with no name, nothing.
        scope.result = hands.filter(|_| !scope.anonymous);
        scope.unrecorded = asynchronous;
        let ends = scope.result.filter(|_| !asynchronous);
        // Each value no parameter holds is noted where a guard reads it, on the step the entry marks.
        let mut marks = false;
        let passes = self.unprobed.passes((span.start, span.end), generator) == Passes::Own;
        if let (Some(region), true, Some(through)) = (hands, passes, self.through.as_mut()) {
            for (start, end, site) in through.sites(params, block, expression) {
                if !self.unprobed.left_out(start) && self.authored.as_ref().is_none_or(|authored| authored.contains(&site)) {
                    self.sites.insert(site.clone());
                    self.passing.insert((start, end), (region, site));
                    marks = true;
                }
            }
        }
        // A probe moved in front of the parameters marks the step there, before a default's own steps are taped,
        // and what was handed over is put back on it.
        let probe = self.probe(entry);
        let marked = match hands {
            Some(region) => format!("{probe},{}", capture::mark(region)),
            _ => probe,
        };
        let plan = params::plan(params, &marked, arrow);
        let stands = match (&plan, marks) {
            (Some(_), _) => capture::Stands::Marked,
            (None, true) => capture::Stands::Marks,
            (None, false) => capture::Stands::Last,
        };
        let handed = hands.and_then(|region| {
            capture::call(region, &capture::parameters(params), &capture::paths(params, block, expression), stands, reached.as_deref())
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
                    // Where the body falls off its end, unless its last statement already left.
                    let left = matches!(body.statements.last(), Some(Statement::ReturnStatement(_) | Statement::ThrowStatement(_)));
                    if let Some(region) = ends.filter(|_| !left) {
                        w.push(body.span.end - 1, format_args!(";{}", capture::exit(region)));
                    }
                }
                Body::Expression(expression) if !body_probe && handed.is_none() => match ends {
                    Some(region) => w.through_tap(region, ".", expression),
                    None => w.visit_expression(expression),
                },
                Body::Expression(expression) => {
                    // `(n) => n * 2` becomes `(n) => (probe, handed, n * 2)`.
                    let span = expression.span();
                    let probe = if body_probe { format!("{},", w.probe(entry)) } else { String::new() };
                    let handed = handed.as_ref().map_or(String::new(), |handed| format!("{handed},"));
                    w.push(span.start, format_args!("({probe}{handed}"));
                    match ends {
                        Some(region) => w.through_tap(region, ".", expression),
                        None => w.visit_expression(expression),
                    }
                    w.push(span.end, format_args!(")"));
                }
            }
        });

        self.scopes.pop();
    }
}
