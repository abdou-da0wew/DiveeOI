# Repository commit hook

Enable this tracked hook after cloning:

```sh
git config --local core.hooksPath .githooks
```

`commit-msg` appends one `Co-authored-by: DiveeAgent <270451464+DiveeAgent@users.noreply.github.com>` trailer to every commit message. It is idempotent, including when a commit is amended.

## Main-branch protection

`pre-push` blocks any update or deletion targeting `refs/heads/main`. Push task branches and open pull requests instead. The hook permits other branch refs and tags; GitHub-side branch protection should also be enabled where available.
