# Contributing to Avansel Viewer

Use the [pull request checklist](.github/pull_request_template.md) for changes and releases. Follow the development steps in the README. Run the browser suite against a clean build. Use AVANSEL_BROWSER=chrome or AVANSEL_BROWSER=msedge to select an installed browser. Keep public examples and API guidance in [the website repository](https://github.com/avansel/avansel.github.io).

## Release

1. Verify the PR checklist, review the declarations and commit the generated bundles along with the matching package version. Test the packed archive in a clean project and prepare the corresponding website PR.
2. Check the main workflow on the merged commit and tag that commit. Attach the same tested archive to the GitHub release and verify its checksum after download.
3. Pin the archive and integrity in the website lockfile. Keep previous module URLs working. Run the production build, reference checks and example tests before publishing.
4. Verify the live guide, examples and standalone module. Record the actual compatibility results and track outstanding device checks explicitly.
