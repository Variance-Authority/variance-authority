//! Source reads used to check recorded local passes.
// compass: variance-authority.reach

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;

use rayon::prelude::*;
use serde_json::Value;

use super::CapturedTexts;
use crate::checkout_layers::root_config;
use crate::text_digests;

/// The source texts a pass is checked against, with digest lookups for its recorded files.
pub(super) struct Disk<'r> {
    root: &'r Path,
    captured: Option<&'r CapturedTexts>,
    digests: HashMap<&'r str, Option<String>>,
}

impl<'r> Disk<'r> {
    pub(super) fn read(root: &'r Path, captured: Option<&'r CapturedTexts>, files: HashSet<&'r str>) -> Option<Self> {
        let digests = files
            .into_par_iter()
            .map(|file| {
                let found = match captured {
                    Some(captured) => captured.read(root, file)?.map(|bytes| text_digests::of_text(&bytes)),
                    None => match text_digests::of_file(&root.join(file)) {
                        Ok(digest) => Some(digest),
                        Err(error) if absent(&error) => None,
                        Err(_) => return None,
                    },
                };
                Some((file, found))
            })
            .collect::<Option<_>>()?;
        Some(Self { root, captured, digests })
    }

    pub(super) fn bytes(&self, file: &str) -> Option<Vec<u8>> {
        match self.captured {
            Some(captured) => captured.read(self.root, file).flatten(),
            None => fs::read(self.root.join(file)).ok(),
        }
    }

    pub(super) fn exists(&self, file: &str) -> bool {
        match self.captured {
            Some(captured) => captured.contains(file),
            None => self.root.join(file).exists(),
        }
    }

    pub(super) fn config(&self) -> Option<Option<Value>> {
        match self.captured {
            Some(captured) => captured.config(self.root).map(|config| config.cloned()),
            None => root_config(self.root),
        }
    }

    pub(super) fn holds(&self, file: &str, digest: &str) -> bool {
        self.digests.get(file).is_some_and(|now| now.as_deref() == Some(digest))
    }
}

fn absent(error: &std::io::Error) -> bool {
    matches!(error.kind(), std::io::ErrorKind::NotFound | std::io::ErrorKind::NotADirectory)
}
