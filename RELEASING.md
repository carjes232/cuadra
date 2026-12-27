# Managing versions

Keep development on short-lived branches from `main`. Review the diff and test before merging. Use branch protection and required checks when the shared repository has a test runner.

Use `package.json` as the version source. The MCP server reads it at startup. Keep the lockfile and [changelog](CHANGELOG.md) in sync. The package stays private. Package publication, repository visibility and release tags are independent decisions.

- Increment the patch for fixes that preserve the interface.
- Increment the minor for new features. Before 1.0, put incompatible changes in a minor release and document migration steps.
- Reserve 1.0 for a stable tool contract and documented settlement behavior. After that, bump the major for incompatible changes. Treat changes to rounding or wallet grouping as behavior changes worth calling out explicitly.

## Prepare a candidate

1. Choose a version. For a patch, run `npm version patch --no-git-tag-version`. Add a matching numbered section at the top of the changelog, including user-visible limitations.
2. For a changed browser shell, update the cache version and asset list in `web/sw.js`. Verify old tabs finish before switching versions. Run `npm run refresh` to rebuild synthetic images and the dependency inventory and remove optional funding profiles from the lockfile. Inspect changed licenses and notices. Only expected dependency updates should change package versions, registry URLs or integrity hashes.
3. From a clean checkout, use the minimum supported runtime. Run `npm ci --engine-strict`, `npm test`, the [browser check](README.md#develop) and `npm run refresh`. Confirm that `git status --short` stays empty. Check the walkthrough total and each balance. Review dependency audit results.
4. Inspect staged changes and the history reachable from the proposed release, including commit messages, authors, committers and filenames. Check for secrets, private paths, real names, service references, personal links and data. Review repository ownership and public-facing metadata separately. Publishing a branch also exposes its earlier commits. Use a separately approved clean snapshot if earlier history should remain private.
5. After release approval, create an annotated tag matching the version, such as `v0.1.1`, on the reviewed commit. Never move a released tag. Correct mistakes in a new patch. Check for existing tags before assigning a version.

A tag does not authorize public access, deployment or package publication. Keep these off until explicitly approved.
