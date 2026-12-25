# Two builds of the site, the live one ("old") and this branch ("new"), served in turn on one machine.
set -u
build() { rm -rf .next; npm run build:vercel > "../build-$1.log" 2>&1 || { tail -40 "../build-$1.log"; exit 1; }; rm -rf "../next-$1"; mv .next "../next-$1"; }
server=""
serve() {
  if [ -n "$server" ]; then kill "$server"; wait "$server" 2>/dev/null || true; fi
  rm -rf .next; cp -R "../next-$1" .next
  node node_modules/next/dist/bin/next start -p 3100 -H 127.0.0.1 > "../server-$1.log" 2>&1 &
  server=$!
  for _ in $(seq 60); do curl -sf -o /dev/null http://127.0.0.1:3100/ && break; sleep 0.5; done
  # Which one answers: only the new one has a menu on the blog.
  echo "serving $1: $(curl -s http://127.0.0.1:3100/blog | grep -c site-header) header on the blog"
}
build new
git fetch -q --depth 1 origin main
echo "other files that differ: $(git diff --name-only FETCH_HEAD -- . ':!app' ':!tests' ':!.github' | wc -l)"
rm -rf app tests && git checkout -q FETCH_HEAD -- app tests
build old
git reset -q && git checkout -q -- app tests && rm -rf .next
echo "left over after the builds: $(git status --short | wc -l)"
