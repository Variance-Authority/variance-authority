//! The regions a decision opens: an `if`, a `switch`, a `try` and a loop.
//!
//! Each returns the label its statement was numbered under, which the list that
//! holds the statement extends into the `…/after` region that follows it. The
//! entries walk declines every one of these, so nothing here runs under it.

use oxc_ast::ast::*;
use oxc_ast_visit::Visit;
use oxc_span::GetSpan;

use super::{Guard, Kind, Walker};

impl Walker<'_> {
    pub(super) fn branch(&mut self, it: &IfStatement) -> String {
        let label = self.step("if");
        self.visit_expression(&it.test);
        let test = it.test.span();
        let guard = |taken| Some(Guard { start: test.start, end: test.end, taken });
        let then = self.region(&it.consequent, Kind::Branch, &format!("{label}/then"));
        self.blocks[then as usize].guard = guard(true);

        let otherwise = match &it.alternate {
            None => {
                let end = it.consequent.span().end;
                let owner = self.owner;
                let ordinal = self.open(Kind::Branch, &format!("{label}/else"), end, end, Some(owner));
                let probe = self.probe(ordinal);
                self.push(end, format_args!(" else{{{probe};}}"));
                ordinal
            }
            Some(alternate) => self.region(alternate, Kind::Branch, &format!("{label}/else")),
        };
        self.blocks[otherwise as usize].guard = guard(false);
        label
    }

    pub(super) fn switched(&mut self, it: &SwitchStatement) -> String {
        let label = self.step("switch");
        let owner = self.owner;
        let path = self.path.clone();
        let mut written = false;
        let cased = self.cased(it);

        self.visit_expression(&it.discriminant);

        for (index, clause) in it.cases.iter().enumerate() {
            let step = match clause.test {
                None => format!("{label}/default"),
                Some(_) => format!("{label}/case#{index}"),
            };
            written |= clause.test.is_none();

            let head = clause.consequent.first().map_or(clause.span.end, |s| s.span().start);
            let ordinal = self.open(Kind::Case, &step, head, clause.span.end, Some(owner));
            self.hit(head, ordinal);

            if let Some(test) = &clause.test {
                self.at(&path, owner, |w| w.visit_expression(test));
            }
            self.cased = cased;
            self.list(&clause.consequent, &step, ordinal);
        }

        if !written {
            let at = it.span.end - 1;
            let ordinal = self.open(Kind::Case, &format!("{label}/default"), at, at, Some(owner));
            // The last case's last statement may end at the `}` with no
            // semicolon, as minified code writes it: `return 1default:` is not
            // a program. With no case there is no statement to end, and a bare
            // `;` is not a clause.
            let separator = if it.cases.is_empty() { "" } else { ";" };
            let probe = self.probe(ordinal);
            self.push(at, format_args!("{separator}default:{probe};"));
        }
        label
    }

    /// Cleanup still runs after a return from this region, so the return cannot end the recorded call.
    /// Returns the flag to restore when the region has been walked.
    pub(super) fn pending_cleanup(&mut self, pending: bool) -> bool {
        let outer = self.scope().unrecorded;
        self.scope().unrecorded = outer || pending;
        outer
    }

    pub(super) fn guarded(&mut self, it: &TryStatement) -> Option<String> {
        let label = (!self.entries).then(|| self.step("try"));
        let owner = self.owner;
        let outer = self.pending_cleanup(it.finalizer.is_some());

        if let Some(label) = &label {
            self.list(&it.block.body, &format!("{label}/try"), owner);
        } else {
            self.visit_block_statement(&it.block);
        }

        if let Some(handler) = &it.handler {
            if let Some(param) = &handler.param {
                self.visit_catch_parameter(param);
            }
            self.handler_block(&handler.body, label.as_deref(), "catch");
        }
        self.scope().unrecorded = outer;

        if let Some(finalizer) = &it.finalizer {
            self.handler_block(finalizer, label.as_deref(), "finally");
        }
        label
    }

    fn handler_block(&mut self, block: &BlockStatement, label: Option<&str>, kind: &str) {
        if let Some(label) = label {
            let path = format!("{label}/{kind}");
            let (region, _) = self.enter((block.span.start, block.span.end), true, Kind::Handler, &path);
            self.list(&block.body, &path, region);
        } else {
            self.visit_block_statement(block);
        }
    }

    /// `init`, `test`, `update`, `left`, `right`, in that order, then the body.
    pub(super) fn looped(&mut self, statement: &Statement) -> Option<String> {
        let (word, body, cleanup) = match statement {
            Statement::ForStatement(it) => ("for", &it.body, false),
            Statement::ForInStatement(it) => ("for", &it.body, false),
            Statement::ForOfStatement(it) => ("for", &it.body, true),
            Statement::WhileStatement(it) => ("while", &it.body, false),
            Statement::DoWhileStatement(it) => ("while", &it.body, false),
            _ => unreachable!("only loops reach here"),
        };
        let label = (!self.entries).then(|| self.step(word));

        match statement {
            Statement::ForStatement(it) => {
                if let Some(init) = &it.init {
                    self.visit_for_statement_init(init);
                }
                if let Some(test) = &it.test {
                    self.visit_expression(test);
                }
                if let Some(update) = &it.update {
                    self.visit_expression(update);
                }
            }
            Statement::ForInStatement(it) => {
                self.visit_for_statement_left(&it.left);
                self.visit_expression(&it.right);
            }
            Statement::ForOfStatement(it) => {
                self.visit_for_statement_left(&it.left);
                self.visit_expression(&it.right);
            }
            Statement::WhileStatement(it) => self.visit_expression(&it.test),
            Statement::DoWhileStatement(it) => self.visit_expression(&it.test),
            _ => {}
        }

        let outer = self.pending_cleanup(cleanup);
        if let Some(label) = &label {
            self.region(body, Kind::Loop, &crate::naming::body(label));
        } else {
            self.visit_statement(body);
        }
        self.scope().unrecorded = outer;
        label
    }
}
