//! The parse columns in `encodeSourceIndex`'s order: the one list that lays
//! a segment's parse half out, beside the writer that fills it.

// compass: variance-authority.reach.source-index

use super::ParseColumns;
use crate::name_table::NameColumn;
use crate::segment::{u32s, u8s, Column};

impl ParseColumns {
    /// The columns in `encodeSourceIndex`'s order, the deleted keys between
    /// the key columns and the request offsets where that order puts them.
    pub fn columns(self, deleted: [Column; 2]) -> Vec<Column> {
        let [deleted_digest, deleted_way] = deleted;
        let [export_signature_start, export_signature_end, export_signature_text] = self.export_signature;
        let [export_doc_start, export_doc_end, export_doc_text] = self.export_doc;
        let [symbol_signature_start, symbol_signature_end, symbol_signature_text] = self.symbol_signature;
        let [symbol_doc_start, symbol_doc_end, symbol_doc_text] = self.symbol_doc;
        let [doc_start, doc_end, doc_text] = self.doc;
        let [nested_signature_start, nested_signature_end, nested_signature_text] = self.nested_signature;
        let [nested_doc_start, nested_doc_end, nested_doc_text] = self.nested_doc;
        let [member_declaration_doc_start, member_declaration_doc_end, member_declaration_doc_text] = self.member_declaration_doc;
        vec![
            u32s("parses.key", self.digest),
            u32s("parses.key-way", self.way),
            deleted_digest,
            deleted_way,
            u32s("parses.requests", self.requests),
            u32s("parses.exports", self.exports),
            u8s("parses.exports-present", self.exports_present),
            u32s("parses.declares", self.declares),
            u8s("parses.declares-present", self.declares_present),
            u32s("parses.unknown", self.unknown),
            u8s("parses.harvested", self.harvested),
            u32s("parses.bytes", self.bytes),
            u32s("parses.lines", self.lines),
            u32s("parses.blocks", self.blocks),
            u32s("parses.doc-start", doc_start),
            u32s("parses.doc-end", doc_end),
            u32s("parses.doc-text", doc_text),
            u32s("requests.value", self.request_value),
            u32s("requests.kind", self.request_kind),
            u32s("requests.line", self.request_line),
            u8s("requests.flags", self.request_flags),
            u32s("requests.bindings", self.request_bindings),
            u8s("requests.republishes", self.request_republishes),
            u32s("bindings.imported", self.binding_imported),
            u32s("bindings.local", self.binding_local),
            u8s("bindings.type", self.binding_type),
            u32s("bindings.line", self.binding_line),
            u32s("exports.exported", self.export_exported),
            u32s("exports.local", self.export_local),
            u32s("exports.from", self.export_from),
            u32s("exports.imported", self.export_imported),
            u8s("exports.type", self.export_type),
            u32s("exports.line", self.export_line),
            u32s("parses.symbols", self.symbols),
            u32s("symbols.name", self.symbol_name),
            u32s("symbols.kind", self.symbol_kind),
            u32s("symbols.line", self.symbol_line),
            u32s("symbols.end-line", self.symbol_end_line),
            u32s("symbols.signature-start", symbol_signature_start),
            u32s("symbols.signature-end", symbol_signature_end),
            u32s("symbols.signature-text", symbol_signature_text),
            u32s("symbols.doc-start", symbol_doc_start),
            u32s("symbols.doc-end", symbol_doc_end),
            u32s("symbols.doc-text", symbol_doc_text),
            u8s("symbols.reach", self.symbol_reach),
            u32s("symbols.supertypes", self.symbol_supertypes),
            u32s("supertypes.name", self.supertype_name),
            u32s("parses.js-exports", self.js_exports),
            u32s("js-exports.symbol", self.js_export_symbol),
            u8s("js-exports.through", self.js_export_through),
            u32s("js-exports.name", self.js_export_name),
            u32s("exports.signature-start", export_signature_start),
            u32s("exports.signature-end", export_signature_end),
            u32s("exports.signature-text", export_signature_text),
            u32s("exports.doc-start", export_doc_start),
            u32s("exports.doc-end", export_doc_end),
            u32s("exports.doc-text", export_doc_text),
            u8s("exports.tags", self.export_tags),
            u32s("exports.line-text", self.export_line_text),
            u32s("parses.mocks-minus", self.mocks_minus),
            u32s("parses.mocks-plus", self.mocks_plus),
            u32s("mocks.minus", self.mock_minus),
            u32s("mocks.plus", self.mock_plus),
            u32s("parses.members", self.members),
            u32s("members.request", self.member_request),
            u32s("members.name", self.member_name),
            u32s("members.line", self.member_line),
            u8s("members.through-default", self.member_through_default),
            u32s("parses.member-declarations", self.member_declarations),
            u32s("member-declarations.name", self.member_declaration_name),
            u32s("member-declarations.kind", self.member_declaration_kind),
            u32s("member-declarations.line", self.member_declaration_line),
            u32s("member-declarations.end-line", self.member_declaration_end_line),
            u32s("member-declarations.on", self.member_declaration_on),
            u32s("member-declarations.doc-start", member_declaration_doc_start),
            u32s("member-declarations.doc-end", member_declaration_doc_end),
            u32s("member-declarations.doc-text", member_declaration_doc_text),
            u32s("member-declarations.line-text", self.member_declaration_line_text),
            u32s("parses.member-uses", self.member_uses),
            u32s("member-uses.name", self.member_use_name),
            u32s("member-uses.line", self.member_use_line),
            u32s("member-uses.of", self.member_use_of),
            u32s("member-uses.how", self.member_use_how),
            u32s("parses.own-uses", self.own_uses),
            u32s("own-uses.name", self.own_use_name),
            u32s("own-uses.line", self.own_use_line),
            u32s("parses.nested", self.nested),
            u32s("nested.name", self.nested_name),
            u32s("nested.kind", self.nested_kind),
            u32s("nested.line", self.nested_line),
            u32s("nested.end-line", self.nested_end_line),
            u32s("nested.signature-start", nested_signature_start),
            u32s("nested.signature-end", nested_signature_end),
            u32s("nested.signature-text", nested_signature_text),
            u32s("nested.doc-start", nested_doc_start),
            u32s("nested.doc-end", nested_doc_end),
            u32s("nested.doc-text", nested_doc_text),
            u32s("nested.holder", self.nested_holder),
            u32s("nested.holder-line", self.nested_holder_line),
            u32s("parses.binding-members", self.binding_members),
            u32s("binding-members.request", self.binding_member_request),
            u32s("binding-members.binding", self.binding_member_binding),
            u32s("binding-members.name", self.binding_member_name),
            u32s("binding-members.line", self.binding_member_line),
            u32s("binding-members.within", self.binding_member_within),
            u32s("binding-within.name", self.binding_within_name),
            u32s("declares.name", self.declare_name),
        ]
        .into_iter()
        .chain(NameColumn::columns(self.names))
        .chain(self.texts.columns())
        .collect()
    }
}
