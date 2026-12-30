# How reg-suit picks its baseline, and where approval fits

reg-suit compares a folder of images with the images stored for an earlier
commit and publishes a report, but it has no command that approves an image.
Take a branch that changes ten images, nine of them as intended and the tenth
not. What happens to the tenth depends on which commit reg-suit compares with,
what an approving review on GitHub does, and what the merge does to a difference
that is still there.

Written in December 2026 from public sources. reg-suit and
[Variance Authority](../README.md) both keep changing, so a limit described
here, in either one, may be gone when you read this. Their current documentation
has the last word.

## The ten images are compared with a commit

[reg-suit](https://github.com/reg-viz/reg-suit) does not take screenshots. Your
own tool writes the images to a folder, and `reg-suit run` then does three
things with it:

1. `sync-expected` downloads the images of an earlier commit;
2. `compare` compares them with your folder;
3. `publish` uploads your folder under the current commit.

The question in step 1 is which earlier commit. With the
[git hash plugin](https://github.com/reg-viz/reg-suit/tree/master/packages/reg-keygen-git-hash-plugin),
it is the one your branch started from. If the ten images belong to commit `E`
below, the expected ones are those of `B`:

```text
main      A ─── B ─── C
                 \
feature           D ─── E      E is compared with B
```

If you merge `main` into the branch, the merge commit takes the place of `B`.

The images of `B` are there because of step 3: every run publishes its images,
with or without differences, and the images of a commit on `main` are what the
next branches are compared with. **Merging is the approval.** After the merge,
the new picture is the expected one, whether or not somebody opened the report,
and that includes the tenth.

## What the green check says about the tenth

Before the merge there is still the pull request, where the
[GitHub notify plugin](https://github.com/reg-viz/reg-suit/tree/master/packages/reg-notify-github-plugin)
sets a failed status on a commit that has differences. When a reviewer approves
the pull request, the status turns green.

That approval is the normal GitHub review, which covers the code and all the
images together. It has no step for accepting nine images and refusing the
tenth, and nothing records which images the reviewer looked at.

## If the comparison is empty or wrong

A reviewer can only notice the tenth image if the report compares it with the
right commit. Three things can prevent that:

- **Every image is new.** The commit it chose has no published images. Run
  reg-suit on every push to `main`, not only on pull requests.
- **It cannot find the commit in CI.** The git hash plugin reads git history and
  needs a branch. Check out the branch itself with `fetch-depth: 0`, because a
  detached `HEAD` is an error.
- **Your history does not have the shape the plugin expects**, for example
  after squash merges. The
  [simple key generator](https://github.com/reg-viz/reg-suit/tree/master/packages/reg-simple-keygen-plugin)
  lets your CI job name both commits.

## Refusing one image out of ten

In Variance Authority, approval is a step of its own: a changed picture stays
changed until somebody accepts it. Merging a pull request can be the approval
there too, or you can choose a stricter way.
[Baseline placement](../placement.md#who-accepts-a-change) describes three, and
the last column says what each of them can do about the tenth image:

| Baselines are in | Somebody accepts by | One image at a time |
|---|---|---|
| The CI cache | ticking a box in the pull request comment | no, the tick accepts all |
| Git | ticking the same box, or running a job; both commit the new images to the branch | in the diff, as files |
| A review service that you host | approving or refusing each image | yes |

The first is the nearest to reg-suit, although the box belongs to one commit, so
a tick from before your last push does not accept what came after. Its weakness
is storage: GitHub deletes a cache that nobody has used for seven days, while
your S3 bucket keeps every commit. Git keeps the history too, but the images
make the repository larger. The review service can refuse the tenth image alone,
and it is one more program to run.

## Keep reg-suit if

- **your images come from something that is not a web page**, such as a game, a
  chart library or a mobile screenshot tool. reg-suit needs only files;
- **your team reads the report in every review**, and one approval for the whole
  pull request is what you want;
- **you want a permanent archive** of the images of each commit in your own
  bucket. Check the `acl` option of the S3 plugin: by default the published
  files are public.

With reg-suit, then, the time to refuse the tenth image is before the merge, and
a reviewer who sees it in the report refuses it by holding back the approval of
the whole pull request. After the merge, it is the picture that the next
branch is compared with.
