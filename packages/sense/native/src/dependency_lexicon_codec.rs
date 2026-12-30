//! The bytes a lexicon keeps a value as, in the crate's codec (`bytes_codec.rs`). One entry's reading is one blob of them, decoded only when a question reaches it, and a
//! record of the sites file is another.

// compass: variance-authority.reach.relations

pub(super) use crate::bytes_codec::{In, Out};
use super::{Api, Identity, Name, Purpose, Readme, Skill, Source};

fn identity(out: &mut Out, identity: &Identity) {
    out.str(&identity.name);
    out.str(&identity.version);
    out.str(&identity.manifest);
}

fn read_identity(input: &mut In) -> Option<Identity> {
    Some(Identity { name: input.string()?, version: input.string()?, manifest: input.string()? })
}

fn strings(out: &mut Out, values: &[String]) { out.list(values, |out, value| out.str(value)); }

fn read_strings(input: &mut In) -> Option<Vec<String>> { input.list(In::string) }

/// One entry's reading as the catalogue keeps it.
pub(super) fn api(api: &Api) -> Vec<u8> {
    let mut out = Out::default();
    out.opt(api.runtime.as_ref(), identity);
    out.opt(api.declarations.as_ref(), identity);
    out.opt(api.entrypoint.as_deref(), Out::str);
    out.opt(api.names.as_deref(), |out, names| out.list(names, |out, name| {
        out.str(&name.name);
        out.str(&name.kind);
        out.str(&name.at);
        out.u32(name.line);
        out.opt(name.signature.as_deref(), Out::str);
        out.opt(name.doc.as_deref(), Out::str);
    }));
    out.opt(api.sources.as_deref(), |out, sources| out.list(sources, |out, source| {
        out.str(&source.at);
        out.str(&source.digest);
    }));
    out.opt(api.unavailable.as_deref(), Out::str);
    out.opt(api.readme.as_ref(), |out, readme| {
        out.str(&readme.at);
        out.opt(readme.lines, Out::u32);
        out.opt(readme.unreadable.as_deref(), Out::str);
    });
    out.opt(api.purpose.as_ref(), |out, purpose| {
        out.opt(purpose.description.as_deref(), Out::str);
        strings(out, &purpose.keywords);
        strings(out, &purpose.headings);
        strings(out, &purpose.said);
        strings(out, &purpose.named);
    });
    out.opt(api.skills.as_deref(), |out, skills| out.list(skills, |out, skill| {
        out.str(&skill.name);
        out.str(&skill.at);
        out.opt(skill.description.as_deref(), Out::str);
        out.opt(skill.unreadable.as_deref(), Out::str);
    }));
    strings(&mut out, &api.looked);
    out.bytes
}

/// The reading `api` wrote, or `None` for bytes it did not write.
pub(super) fn read_api(bytes: &[u8]) -> Option<Api> {
    let mut input = In::new(bytes);
    let input = &mut input;
    let api = Api {
        runtime: input.opt(read_identity)?,
        declarations: input.opt(read_identity)?,
        entrypoint: input.opt(In::string)?,
        names: input.opt(|input| input.list(|input| Some(Name {
            name: input.string()?, kind: input.string()?, at: input.string()?, line: input.u32()?,
            signature: input.opt(In::string)?, doc: input.opt(In::string)?,
        })))?,
        sources: input.opt(|input| input.list(|input| Some(Source { at: input.string()?, digest: input.string()? })))?,
        unavailable: input.opt(In::string)?,
        readme: input.opt(|input| Some(Readme { at: input.string()?, lines: input.opt(In::u32)?, unreadable: input.opt(In::string)? }))?,
        purpose: input.opt(|input| Some(Purpose {
            description: input.opt(In::string)?, keywords: read_strings(input)?, headings: read_strings(input)?,
            said: read_strings(input)?, named: read_strings(input)?,
        }))?,
        skills: input.opt(|input| input.list(|input| Some(Skill {
            name: input.string()?, at: input.string()?, description: input.opt(In::string)?, unreadable: input.opt(In::string)?,
        })))?,
        looked: read_strings(input)?,
    };
    input.done().then_some(api)
}
