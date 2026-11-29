#!/usr/bin/env sh
# ---------------------------------------------------------------------------
# Single source of truth for this repo's commit & branch rules.
#
# Sourced by BOTH the local git hooks (.githooks/*) and the CI pipeline
# (.gitlab-ci.yml) so the two can never drift apart. Editing the rules means
# editing only this file.
# ---------------------------------------------------------------------------

# Allowed commit types.  Format:  "<type>: <description>"
COMMIT_TYPES='feature update delete create fix docs refactor test ci chore hotfix revert security'

# Allowed branch-name prefixes.  Format:  "<prefix>/<name>"
BRANCH_PREFIXES='feature fix hotfix refactor chore docs test'

# Commit author email must end with "@<this>"
EMAIL_DOMAIN='presidio.com'

# Long-lived branches that are exempt from the prefix rule.
EXEMPT_BRANCHES='main dev staging'
