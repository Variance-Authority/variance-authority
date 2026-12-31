//! The places in an expression that the expression may pass over: the right
//! side of `&&`, `||` and `??`, either branch of `? :`, and a default, of a
//! pattern, a parameter or an assignment. One statement of them, for each
//! visitor that marks what stands there through its own `guarded`.

// compass: variance-authority.reach.source-scan

/// The visits of those places, for an `impl Visit<'a>` whose type has `fn guarded(&mut self, impl FnOnce(&mut Self))`.
macro_rules! visits_of_what_may_be_passed_over {
    () => {
        fn visit_conditional_expression(&mut self, it: &oxc_ast::ast::ConditionalExpression<'a>) {
            self.visit_expression(&it.test);
            self.guarded(|this| {
                this.visit_expression(&it.consequent);
                this.visit_expression(&it.alternate);
            });
        }

        fn visit_logical_expression(&mut self, it: &oxc_ast::ast::LogicalExpression<'a>) {
            self.visit_expression(&it.left);
            self.guarded(|this| this.visit_expression(&it.right));
        }

        fn visit_assignment_pattern(&mut self, it: &oxc_ast::ast::AssignmentPattern<'a>) {
            self.visit_binding_pattern(&it.left);
            self.guarded(|this| this.visit_expression(&it.right));
        }

        fn visit_formal_parameter(&mut self, it: &oxc_ast::ast::FormalParameter<'a>) {
            self.visit_decorators(&it.decorators);
            self.visit_binding_pattern(&it.pattern);
            if let Some(annotation) = &it.type_annotation {
                self.visit_ts_type_annotation(annotation);
            }
            if let Some(initializer) = &it.initializer {
                self.guarded(|this| this.visit_expression(initializer));
            }
        }

        fn visit_assignment_target_with_default(&mut self, it: &oxc_ast::ast::AssignmentTargetWithDefault<'a>) {
            self.visit_assignment_target(&it.binding);
            self.guarded(|this| this.visit_expression(&it.init));
        }

        fn visit_assignment_target_property_identifier(&mut self, it: &oxc_ast::ast::AssignmentTargetPropertyIdentifier<'a>) {
            self.visit_identifier_reference(&it.binding);
            if let Some(init) = &it.init {
                self.guarded(|this| this.visit_expression(init));
            }
        }
    };
}

pub(crate) use visits_of_what_may_be_passed_over;
