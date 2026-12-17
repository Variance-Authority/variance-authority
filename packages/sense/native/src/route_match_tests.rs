use super::Patterns;

/// The addresses of `patterns` that serve `path`.
fn serving<'a>(patterns: &[&'a str], path: &str) -> Vec<&'a str> {
    let read = Patterns::of(patterns.iter().enumerate().map(|(row, address)| (row, *address)));
    read.serving(path).iter().map(|&row| patterns[row]).collect()
}

#[test]
fn an_address_goes_to_the_most_specific_route_whatever_order_they_are_named_in() {
    let patterns = ["/[[...all]]", "/shop/[...rest]", "/shop/[id]", "/[page]", "/about", "/shop/sale"];
    assert_eq!(serving(&patterns, "/about"), ["/about"]);
    assert_eq!(serving(&patterns, "/terms"), ["/[page]"]);
    assert_eq!(serving(&patterns, "/shop/sale"), ["/shop/sale"]);
    assert_eq!(serving(&patterns, "/shop/7"), ["/shop/[id]"]);
    assert_eq!(serving(&patterns, "/shop/7/reviews"), ["/shop/[...rest]"]);
    assert_eq!(serving(&patterns, "/a/b"), ["/[[...all]]"]);
    assert_eq!(serving(&patterns, "/"), ["/[[...all]]"], "an optional catch-all serves the address above it");
}

#[test]
fn the_leftmost_segment_decides_between_two_dynamic_routes() {
    assert_eq!(serving(&["/[lang]/blog/new", "/en/[section]/[slug]"], "/en/blog/new"), ["/en/[section]/[slug]"]);
}

#[test]
fn an_address_that_ends_in_no_route_below_a_fixed_segment_is_tried_below_a_dynamic_one() {
    let patterns = ["/en/[section]/new", "/[lang]/blog/[slug]", "/en/[...rest]"];
    assert_eq!(serving(&patterns[..2], "/en/blog/old"), ["/[lang]/blog/[slug]"]);
    assert_eq!(serving(&patterns, "/en/blog/old"), ["/en/[...rest]"], "a catch-all below the fixed segment comes first");
    assert_eq!(serving(&patterns[..2], "/en/about/old"), [""; 0]);
}

#[test]
fn a_catch_all_needs_a_segment_and_an_optional_one_does_not() {
    assert_eq!(serving(&["/docs/[...slug]"], "/docs"), [""; 0]);
    assert_eq!(serving(&["/docs/[[...slug]]"], "/docs"), ["/docs/[[...slug]]"]);
    assert_eq!(serving(&["/docs/[[...slug]]"], "/doc"), [""; 0]);
}

#[test]
fn a_slash_at_the_end_is_no_segment() {
    assert_eq!(serving(&["/", "/about", "/[page]"], "/about/"), ["/about"]);
    assert_eq!(serving(&["/", "/about", "/[page]"], "/"), ["/"]);
}

#[test]
fn a_segment_is_decoded_after_the_address_is_split() {
    assert_eq!(serving(&["/caf\u{e9}", "/[page]"], "/caf%C3%A9"), ["/caf\u{e9}"]);
    assert_eq!(serving(&["/a/b", "/[page]"], "/a%2Fb"), ["/[page]"], "an encoded slash parts no segment");
    assert_eq!(serving(&["/[page]"], "/%E0%A4%A"), ["/[page]"], "what does not decode is still a segment");
}

#[test]
fn two_routes_of_one_shape_both_serve_the_address() {
    assert_eq!(serving(&["/photo/[id]", "/photo/[photo]"], "/photo/3"), ["/photo/[id]", "/photo/[photo]"]);
}
