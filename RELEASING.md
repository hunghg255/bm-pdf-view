# Releasing

`bm-pdf-view` is the only package published to npm. The `@bm-pdf-view/*` workspace packages are
private modules that it bundles, so there is no npm organization or scope to set up. The React UI
is not on npm: it is the shadcn registry, deployed with the docs to
https://hunghg255.github.io/bm-pdf-view/r/ by the Pages workflow.

Releases are tag-driven: pushing a tag `v<semver>` runs
[`.github/workflows/release.yml`](.github/workflows/release.yml).

## One-time setup

1. **The npm name.** `bm-pdf-view` must be free on npm (it is as of this writing) or already belong
   to the account that owns the token. The first publish claims it.
2. **The token.** On npmjs.com, create a token that can publish: a *granular access token* with
   read and write access to packages (scoped to `bm-pdf-view` once it exists), or a classic
   *Automation* token, which skips the 2FA prompt that would stop CI. Save it as the repository
   secret `NPM_TOKEN` (GitHub: Settings, Secrets and variables, Actions).
3. **Provenance** needs nothing more: the workflow has `id-token: write` and runs on GitHub-hosted
   runners from a public repository.
4. **The registry URL.** `pnpm registry:build` bakes https://hunghg255.github.io/bm-pdf-view/r into
   the registry items. Pages must serve the docs site from GitHub Actions (Settings, Pages, Source:
   GitHub Actions). Set `REGISTRY_URL` to build for another host.

## Cutting a release

```sh
git switch main && git pull
pnpm release 0.2.0             # or 0.3.0-beta.1, 1.0.0-rc.1, ... (--dry-run to preview)
git push origin main v0.2.0    # the command it prints
```

`pnpm release <version>` (scripts/release/release.mjs):

1. checks the tree is clean, you are on `main`, level with `origin/main`, and the tag is new;
2. sets the version of `bm-pdf-view` and, in lockstep, of every `@bm-pdf-view/*` workspace module
   (scripts/release/set-version.mjs);
3. adds a `CHANGELOG.md` section listing the commits since the previous `v*` tag;
4. commits `release: vX.Y.Z` and creates the annotated tag `vX.Y.Z`. It does not push.

To undo before pushing: `git tag -d vX.Y.Z && git reset --hard HEAD~1`.

## What the workflow does

On the tag push, the Release workflow:

1. installs from the lockfile and fetches the test fixtures;
2. sets the version from the tag (so the tag decides, even if the commit says otherwise) and picks
   the npm dist-tag: `latest` for `v1.2.3`, the prerelease id for `v1.2.3-beta.1` (`beta`),
   `-next.N` (`next`), `-alpha.N` (`alpha`), `-rc.N` (`rc`); a numeric prerelease (`-1`) goes to
   `next`;
3. builds, runs the engine, core and plugin tests, and `pnpm check:package` (the packed tarball
   installed alone in a fresh project: every subpath imports and typechecks, page 1 renders);
4. publishes with `pnpm -r publish --access public --no-git-checks --provenance --tag <dist-tag>`,
   which publishes `bm-pdf-view` only, and skips it when that version is already on npm, so a
   failed run can be re-run;
5. creates (or updates) the GitHub Release for the tag with the install commands and the
   CHANGELOG section; prereleases are marked as such.

Users then install `npm install bm-pdf-view` (latest) or `npm install bm-pdf-view@beta`.

## Checking a release locally

```sh
pnpm build
pnpm check:package                                   # the tarball as a consumer gets it
node scripts/release/set-version.mjs 0.0.0-test.0    # temporary version
pnpm -r publish --dry-run --no-git-checks            # must list exactly one package: bm-pdf-view
git checkout -- 'packages/**/package.json'           # put the versions back
```

## Tiếng Việt

Chỉ có một gói phát hành lên npm là `bm-pdf-view`. Các gói `@bm-pdf-view/*` trong workspace là
module nội bộ (private) được đóng gói vào nó, nên **không cần tạo tổ chức (org) hay scope trên npm**.
Phần React không lên npm mà là registry của shadcn, được triển khai cùng trang tài liệu lên
https://hunghg255.github.io/bm-pdf-view/r/.

Phát hành dựa trên tag: đẩy (push) một tag `v<semver>` sẽ chạy
[`.github/workflows/release.yml`](.github/workflows/release.yml).

### Thiết lập một lần

1. **Tên gói trên npm:** `bm-pdf-view` phải còn trống (hiện vẫn trống) hoặc đã thuộc về tài khoản
   sở hữu token. Lần phát hành đầu tiên sẽ giữ tên này.
2. **Token:** trên npmjs.com tạo token có quyền publish: *granular access token* có quyền đọc và
   ghi gói (giới hạn cho `bm-pdf-view` khi gói đã tồn tại), hoặc token cổ điển loại *Automation*
   (không bị hỏi 2FA làm dừng CI). Lưu vào secret của repo tên `NPM_TOKEN` (GitHub: Settings,
   Secrets and variables, Actions).
3. **Provenance** không cần làm gì thêm: workflow có `id-token: write` và chạy trên runner của
   GitHub với repo công khai.
4. **Địa chỉ registry:** `pnpm registry:build` ghi sẵn https://hunghg255.github.io/bm-pdf-view/r vào
   các item. Trong Settings, Pages, chọn Source: GitHub Actions. Đặt `REGISTRY_URL` nếu dùng host khác.

### Phát hành

```sh
git switch main && git pull
pnpm release 0.2.0             # hoặc 0.3.0-beta.1, 1.0.0-rc.1, ... (--dry-run để xem trước)
git push origin main v0.2.0    # lệnh được in ra ở cuối
```

`pnpm release <version>` kiểm tra cây làm việc sạch, đang ở `main` và đã cập nhật với
`origin/main`, tag chưa tồn tại; đặt phiên bản cho `bm-pdf-view` và đồng bộ cho mọi module
`@bm-pdf-view/*`; thêm một mục vào `CHANGELOG.md` từ các commit kể từ tag `v*` trước; commit
`release: vX.Y.Z` và tạo tag có chú thích `vX.Y.Z`. Lệnh **không tự push**. Muốn hủy trước khi
push: `git tag -d vX.Y.Z && git reset --hard HEAD~1`.

Khi tag được push, workflow đặt phiên bản theo tag và chọn dist-tag: `latest` cho bản ổn định,
hoặc tên bản thử nghiệm (`beta`, `next`, `alpha`, `rc`) cho prerelease; build, chạy test (engine,
core, plugin) và `pnpm check:package`; rồi `pnpm -r publish --access public --no-git-checks
--provenance --tag <dist-tag>` (chỉ một gói `bm-pdf-view`, bỏ qua nếu phiên bản đã có trên npm nên
có thể chạy lại); cuối cùng tạo GitHub Release kèm lệnh cài đặt và nội dung CHANGELOG.

Người dùng cài: `npm install bm-pdf-view` (bản mới nhất) hoặc `npm install bm-pdf-view@beta`.
