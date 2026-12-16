//! How a declared path becomes an address: under its parents for React Router, off its route id for TanStack Router.

use super::{file_route, shown, under};

#[test]
fn a_path_joins_its_parent_and_an_absolute_one_must_start_with_it() {
    for (above, path, joined) in [("", "/", "/"), ("", "about", "/about"), ("/", "/about", "/about"), ("/app", "", "/app"), ("/app", "users/:id", "/app/users/:id"), ("/app", "/app/users", "/app/users"), ("/app/", "*", "/app/*")] {
        assert_eq!(under(above, path).map(|address| shown(&address)).as_deref(), Ok(joined), "{path} under {above}");
    }
    assert_eq!(under("/app", "/users"), Err("its path `/users` does not start with its parent's, `/app`, and the router refuses it".to_owned()));
}

#[test]
fn a_route_id_gives_its_address_without_layouts_groups_and_marks() {
    for (id, address) in [
        ("/", Some("/")),
        ("/posts/$id", Some("/posts/$id")),
        ("/posts/", Some("/posts")),
        ("/_signed/", Some("/")),
        ("/_signed/posts_/$id/edit", Some("/posts/$id/edit")),
        ("/(auth)/sign-in", Some("/sign-in")),
        ("/files/$", Some("/files/$")),
        ("/_signed", None),
        ("/posts/_layout", None),
        ("/(auth)", None),
    ] {
        assert_eq!(file_route(id), Ok(address.map(str::to_owned)), "{id}");
    }
    assert!(file_route("posts").is_err() && file_route("/a[.]json").is_err());
}
