# pushes a folder as a branch of its own: bash lab/push.sh <branch> <folder>
cd "$2" || exit 0; touch none; rm -rf .git
git init -q -b "$1"; git config user.name "github-actions[bot]"; git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -A && git commit -qm "lab ${GITHUB_SHA::7}"
git push -qf "https://x-access-token:$TOKEN@github.com/$GITHUB_REPOSITORY.git" "$1"
