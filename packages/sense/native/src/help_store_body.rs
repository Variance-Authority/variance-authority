//! The columns of a questions segment, in the one order a reader finds them: a cold encode (`body_of`) and a
//! merge of rows and a layer (`help_store_merge_terms.rs`) each fill a [`Body`], and it writes them alike.

// compass: variance-authority.report.agent-surface

use crate::segment::{u32s, u8s, Column};

/// A segment's columns of questions, by what each holds. A pair is a run's offsets and its rows or blob.
pub(crate) struct Body {
    pub(crate) strings: (Vec<u32>, Vec<u8>),
    pub(crate) files: Vec<u32>,
    pub(crate) names: Vec<u32>,
    pub(crate) names_lower: (Vec<u32>, Vec<u8>),
    pub(crate) names_pub: (Vec<u32>, Vec<u32>),
    pub(crate) names_exp: (Vec<u32>, Vec<u32>),
    pub(crate) pub_name: Vec<u32>,
    /// spec, kind, doc, at, declared, line, signature, mentionAt, mentionLine, mentionText.
    pub(crate) entries: [Vec<u32>; 10],
    pub(crate) sites_off: Vec<u32>,
    pub(crate) td_off: Vec<u32>,
    pub(crate) doc_lower: (Vec<u32>, Vec<u8>),
    pub(crate) exp_name: Vec<u32>,
    /// at, by, line, doc, bound, declaration, boundLine, signature.
    pub(crate) exports: [Vec<u32>; 8],
    pub(crate) exp_kind: Vec<u8>,
    pub(crate) exp_doc_lower: (Vec<u32>, Vec<u8>),
    pub(crate) exp_type: Vec<u8>,
    /// The use columns, by, at, line, flags, throughLine, local and name.
    pub(crate) uses: Vec<Column>,
    pub(crate) pkg_name: Vec<u32>,
    pub(crate) pkg_entry: Vec<u8>,
    pub(crate) pkg_open_off: Vec<u32>,
    /// subpath, source, entryOff, wholeOff.
    pub(crate) openings: [Vec<u32>; 4],
    /// The deep import columns, specifier, by, at, line, to, namesOff and groups.
    pub(crate) deep: Vec<Column>,
    pub(crate) unreadable: Vec<u32>,
    /// The terms and their five postings.
    pub(crate) terms: Vec<Column>,
}

impl Body {
    pub(crate) fn columns(self) -> Vec<Column> {
        let Body {
            strings, files, names, names_lower, names_pub, names_exp, pub_name, entries, sites_off, td_off, doc_lower, exp_name, exports,
            exp_kind, exp_doc_lower, exp_type, uses, pkg_name, pkg_entry, pkg_open_off, openings, deep, unreadable, terms,
        } = self;
        let [spec, kind, doc, at, declared, line, signature, mention_at, mention_line, mention_text] = entries;
        let [exp_at, exp_by, exp_line, exp_doc, exp_bound, exp_declaration, exp_bound_line, exp_signature] = exports;
        let [subpath, source, entry_off, whole_off] = openings;
        let mut columns = vec![
            u32s("strings.off", strings.0), u8s("strings.blob", strings.1), u32s("files", files),
            u32s("names.name", names), u32s("names.lowerOff", names_lower.0), u8s("names.lower", names_lower.1),
            u32s("names.pubOff", names_pub.0), u32s("names.pub", names_pub.1), u32s("names.expOff", names_exp.0), u32s("names.exp", names_exp.1),
            u32s("pub.name", pub_name), u32s("pub.spec", spec), u32s("pub.kind", kind), u32s("pub.doc", doc), u32s("pub.at", at),
            u32s("pub.sitesOff", sites_off), u32s("pub.tdOff", td_off), u32s("pub.docLowerOff", doc_lower.0), u8s("pub.docLower", doc_lower.1),
            u32s("pub.declared", declared), u32s("pub.line", line), u32s("pub.signature", signature),
            u32s("pub.mentionAt", mention_at), u32s("pub.mentionLine", mention_line), u32s("pub.mentionText", mention_text),
            u32s("exp.name", exp_name), u32s("exp.at", exp_at), u32s("exp.by", exp_by), u32s("exp.line", exp_line), u8s("exp.kind", exp_kind),
            u32s("exp.doc", exp_doc), u32s("exp.docLowerOff", exp_doc_lower.0), u8s("exp.docLower", exp_doc_lower.1),
            u8s("exp.type", exp_type), u32s("exp.bound", exp_bound), u32s("exp.declaration", exp_declaration),
            u32s("exp.boundLine", exp_bound_line), u32s("exp.signature", exp_signature),
        ];
        columns.extend(uses);
        columns.extend([
            u32s("pkg.name", pkg_name), u8s("pkg.entry", pkg_entry), u32s("pkg.openOff", pkg_open_off),
            u32s("open.subpath", subpath), u32s("open.source", source), u32s("open.entryOff", entry_off), u32s("open.wholeOff", whole_off),
        ]);
        columns.extend(deep);
        columns.push(u32s("unreadable", unreadable));
        columns.extend(terms);
        columns
    }
}
