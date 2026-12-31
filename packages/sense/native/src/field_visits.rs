//! When a class's field runs its value: a static one where the class is
//! defined, an instance's when the class is constructed, which is a call like
//! any other. One statement of it, for each visitor that tells what runs at
//! once from what waits for a call.

// compass: variance-authority.reach.source-scan

/// The visits of a class's fields, for an `impl Visit<'a>` whose type has `fn inside(&mut self, start: u32, impl
/// FnOnce(&mut Self))`, which walks what waits for a call and starts at `start`.
macro_rules! visits_of_fields {
    (@one $visit:ident $field:ident) => {
        fn $visit(&mut self, it: &oxc_ast::ast::$field<'a>) {
            self.visit_decorators(&it.decorators);
            if it.computed {
                self.visit_property_key(&it.key);
            }
            if let Some(value) = &it.value {
                match it.r#static {
                    true => self.visit_expression(value),
                    false => self.inside(it.span.start, |this| this.visit_expression(value)),
                }
            }
        }
    };
    () => {
        crate::field_visits::visits_of_fields!(@one visit_property_definition PropertyDefinition);
        crate::field_visits::visits_of_fields!(@one visit_accessor_property AccessorProperty);
    };
}

pub(crate) use visits_of_fields;
