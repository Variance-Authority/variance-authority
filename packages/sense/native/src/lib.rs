//! The scanning path of `@variance-authority/sense`, on one side of the boundary.
//!
//! A cold scan of a large monorepo is not slow because any one library is slow —
//! the parser is already Rust, and so is the resolver. It is slow because every
//! file's result is deserialized into JavaScript objects, walked there, and
//! resolved from there, one file at a time. This crate is where that stops: git
//! identity, the path set, parsing, extraction and resolution stay together, and
//! the boundary carries compact answers rather than a graph.
//!
//! The rule the surface below is built on is that **no per-node object crosses
//! it**. A method here returns a digest, a count, a fold, or a batch of columns.
//! Anything that would hand JavaScript one object per file or one object per
//! edge belongs on the JavaScript side, where it already exists.

#![deny(clippy::all)]

use variance_sense_instrument::digest;
use variance_sense_read::{assigned_object, declared_role, harvest, help_member_uses, loads, member_declarations, members, order, read, source_size, style};
#[cfg(feature = "grammars")]
use variance_sense_read::{grammar, languages};

mod acquire;
mod append_index;
mod batch;
mod bytes_codec;
mod condition_definitions;
mod case_charge;
mod case_fold;
mod case_id;
mod case_last_lay;
mod case_last_napi;
mod case_lines;
mod case_motion_modules;
mod case_reach;
mod case_readings;
mod case_regions;
mod case_readings_lay;
mod case_owner;
mod case_said;
mod case_said_napi;
mod case_shard;
mod case_times;
mod case_visits;
pub mod cli;
mod covering_answer;
mod covering_seen;
mod covering_view;
mod checkout_layers;
mod commit_changes;
mod commit_text;
mod compact;
#[cfg(any(target_os = "macos", target_os = "linux"))]
mod large_alloc;
#[cfg(any(target_os = "macos", target_os = "linux"))]
#[global_allocator]
static ALLOCATOR: large_alloc::Mapped = large_alloc::Mapped;
mod conditions;
mod conventions;
mod coverage_rows;
mod crossing_sets;
mod daemon_napi;
mod declared_roles_check;
mod dependency_lexicon;
mod dependency_namespace;
mod distill_brings;
mod distill_cases;
mod distill_gather;
mod distill_own;
mod distill_pairs;
mod distill_rank;
mod distill_read;
mod edits_since;
mod emitted;
mod entrypoints;
mod external_dependencies;
mod generation;
mod git;
#[cfg(test)]
mod git_fixture;
mod git_inputs;
mod git_names;
mod git_store;
mod git_tree;
mod glob_importers;
pub use git_tree::{git_tree, git_tree_for, GitTree};
mod governed_tests;
mod graph_components;
mod graph_dominators;
mod graph_index;
mod grep_fold;
#[cfg(unix)]
mod grep_file_index;
mod grep_signatures;
mod chain_lookup;
mod change_names;
mod change_tree;
mod held;
mod file_stamp;
mod files_seen;
mod cache_folder;
#[cfg(unix)]
mod held_listing;
mod help;
use help::*;
mod import_choice;
mod import_choice_napi;
mod index;
mod index_chain;
mod index_reader;
mod breadth_first;
mod index_reads;
mod index_turn;
mod instrument;
mod journey;
mod journey_columns;
mod journey_compose;
mod journey_entered;
mod journey_forks;
mod journey_format;
mod journey_grade;
mod journey_graph;
mod journey_groups;
mod jsonc;
mod journal_files;
mod journal_scan;
mod journey_journal;
mod journey_lazy;
mod journey_loaders;
mod journey_map;
mod journey_masks;
mod journey_output;
mod journey_paths;
mod journey_query;
mod journey_read;
mod journey_resonance;
mod journey_record;
mod journey_scope;
mod journey_select;
mod journey_stitch;
mod journeys;
mod journeys_among;
mod journeys_answer;
mod journeys_bridges;
mod journeys_crossed;
mod journeys_fold;
mod journeys_graph;
mod journeys_parse;
mod journeys_read;
mod journeys_record;
mod last_run;
mod journeys_roots;
mod journeys_steps;
mod journeys_walk;
mod line_digests;
mod line_map;
mod line_map_napi;
mod line_runs;
mod line_runs_napi;
mod lfs;
mod listing;
mod lockfile;
mod log;
mod publication_inputs;
mod publication_seed;
mod louvain;
mod mainline_kept;
mod manifest_moved;
pub mod memory_ceiling;
mod module_moved;
mod module_readers;
mod module_shape;
mod module_settled;
mod module_verdict;
mod name_table;
mod off_thread;
mod orient_declarations;
mod orient_map;
mod orient_map_catalogued;
mod orient_map_closure;
mod orient_map_cycles;
mod orient_map_entries;
mod orient_map_folders;
mod orient_map_head;
mod orient_map_inputs;
mod orient_map_layers;
mod orient_map_pages;
mod orient_map_read;
mod orient_map_roles;
mod orient_map_roles_ask;
mod orient_map_route_tables;
mod orient_map_routes;
mod orient_map_rows;
mod orient_map_shipped;
mod orient_map_signals;
mod orient_map_state;
mod orient_map_tables;
mod orient_map_tree;
mod orient_map_walk;
mod package_flows;
mod package_graph;
mod package_owners;
mod paired_regions;
mod placed_regions;
mod placed_regions_napi;
mod package_reexports;
mod product_source;
mod probe_note;
mod published_index;
mod parse_columns;
mod parse_origin;
mod parse_store;
mod passed_over;
mod field_visits;
mod path;
mod repo_path;
mod rarity;
mod source_trees;
mod promisor;
mod block_owner;
mod region_effects;
mod left_out;
mod load_sites;
mod module_text;
mod module_writes;
mod region_guards;
mod region_holders;
mod region_layout;
mod region_layout_napi;
mod region_parts;
mod region_pattern;
mod region_possible;
mod range_reach;
mod read_any;
mod read_napi;
mod reading_lines;
mod ready_index;
mod record;
mod ran_at_commit;
mod recorded_text;
mod recordings;
mod record_case_names;
mod record_combine;
mod record_coverage;
mod record_coverage_address;
mod record_coverage_columns;
mod record_coverage_crossers;
mod record_coverage_dictionary;
mod record_coverage_encode;
mod record_coverage_fold;
mod record_coverage_layer;
mod record_coverage_recut;
mod record_coverage_started;
mod record_coverage_time;
#[cfg(test)]
mod record_fixture;
mod record_layout;
mod record_attempts;
mod record_attempts_napi;
mod record_parts;
mod record_start;
mod recorded_failures;
mod resolve;
mod resolve_export;
mod resolve_glob;
mod resolve_jvm;
mod resolve_python;
mod resolve_rust;
mod rust_modules;
mod rust_reexports;
mod rust_witness;
mod resolve_swift;
mod route_declarations;
mod route_applications;
mod route_join;
mod route_match;
mod route_visits;
mod routes_reached;
mod run_crossings;
mod run_crossings_napi;
mod source_roots;
mod seed;
mod segment;
mod side_effects;
mod suite_ignore;
mod source_query;
mod source_tree;
mod source_update;
mod stages;
mod specifier;
mod stored;
mod story_amplifier_rows;
mod story_amplifiers;
mod story_amplifiers_marks;
mod story_amplifiers_napi;
mod story_compare;
mod story_compare_napi;
mod story_compare_read;
mod story_compare_said;
mod story_file;
mod story_fold;
mod story_hidden;
mod story_read_napi;
mod story_places;
mod story_regions;
mod story_sized;
mod story_sized_napi;
mod story_route;
#[cfg(test)]
mod story_route_fixtures;
mod story_said;
mod story_view;
mod story_levels;
mod story_tree;
mod story_text;
mod story_js;
mod story_json;
mod story_owners_napi;
mod story_page;
mod story_answer;
#[cfg(test)]
mod story_answer_fixtures;
mod story_answer_json;
mod story_repeats_text;
mod story_told;
mod story_handed;
mod story_walks;
mod text_cut;
#[cfg(feature = "grammars")]
mod python_coverage;
#[cfg(feature = "grammars")]
mod python_cut;
#[cfg(feature = "grammars")]
mod rust_cut;
#[cfg(feature = "grammars")]
mod rust_coverage;
#[cfg(feature = "grammars")]
mod rust_story;
mod text_diff;
mod text_digests;
mod tree;
mod tree_watch;
mod unrun_lines;
#[cfg(unix)]
mod watchman;
mod witness;
mod workspace_checkout_view;
mod workspace_members;
mod workspace_offerings;
mod workspace_members_napi;
mod world;

pub use seed::seed_files;

