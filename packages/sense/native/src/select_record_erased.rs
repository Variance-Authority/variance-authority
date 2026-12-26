//! Whether inserted text only binds names, so that it runs nothing where it stands.

// compass: variance-authority.reach

use napi_derive::napi;
use oxc_allocator::Allocator;
use oxc_ast::ast::*;
use oxc_parser::Parser;

/// True when `added` is at least one top-level statement and the compiler
/// removes every one of them. A fragment, a comment and a statement that runs
/// are all charged by their lines.
pub(super) fn binds_only(added: &str) -> bool {
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, added, SourceType::tsx()).parse();
    let program = &parsed.program;
    !parsed.fatal_error
        && parsed.diagnostics.is_empty()
        && program.directives.is_empty()
        && !program.body.is_empty()
        && program.body.iter().all(statement)
}

/// `binds_only`, as the Node side asks it.
/// bound: in, the text one hunk added; out, one boolean
#[napi(js_name = "bindsOnly")]
pub fn binds_only_napi(added: String) -> bool {
    binds_only(&added)
}

fn statement(one: &Statement<'_>) -> bool {
    match one {
        Statement::ImportDeclaration(import) => import.import_kind == ImportOrExportKind::Type,
        Statement::ExportAllDeclaration(export) => export.export_kind == ImportOrExportKind::Type,
        // Specifiers marked `type` keep the edge under one compiler option.
        Statement::ExportFromDeclaration(export) => export.export_kind == ImportOrExportKind::Type,
        Statement::ExportNamedDeclaration(_) => true,
        Statement::ExportDeclaration(export) => declaration(&export.declaration),
        Statement::ExportDefaultDeclaration(export) => match &export.declaration {
            ExportDefaultDeclarationKind::FunctionDeclaration(function) => ambient(function),
            ExportDefaultDeclarationKind::ClassDeclaration(class) => class.declare,
            ExportDefaultDeclarationKind::TSInterfaceDeclaration(_) => true,
            _ => false,
        },
        _ => one.as_declaration().is_some_and(declaration),
    }
}

fn declaration(one: &Declaration<'_>) -> bool {
    match one {
        Declaration::TSTypeAliasDeclaration(_) | Declaration::TSInterfaceDeclaration(_) => true,
        Declaration::FunctionDeclaration(function) => ambient(function),
        Declaration::VariableDeclaration(variable) => variable.declare,
        Declaration::ClassDeclaration(class) => class.declare,
        // Any other enum runs, and may write into one that was already there.
        Declaration::TSEnumDeclaration(one) => one.r#const || one.declare,
        Declaration::TSExternalModuleDeclaration(module) => module.declare,
        Declaration::TSNamespaceDeclaration(module) => module.declare,
        Declaration::TSGlobalDeclaration(module) => module.declare,
        Declaration::TSImportEqualsDeclaration(_) => false,
    }
}

fn ambient(function: &Function<'_>) -> bool {
    function.declare || function.body.is_none()
}

#[cfg(test)]
#[path = "select_record_erased_tests.rs"]
mod tests;
