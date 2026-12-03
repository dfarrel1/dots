## 🚀 Summary

This PR fixes an issue with the session list and makes several improvements to enhance the overall robustness and reliability of the session-top display.

## ✨ Changes

- `claude/plugins/agent-workflow/bin/session-top`: Updated the idle detection logic
- `claude/plugins/agent-workflow/bin/session-top`: Modified timestamp handling
- `claude/plugins/agent-workflow/bin/session-top`: Refactored for clarity
- `claude/plugins/agent-workflow/README.md`: Updated documentation

## 🔍 Root Cause Analysis

After a comprehensive investigation of the codebase, the root cause was identified in the idle detection logic. The previous implementation relied on file modification timestamps, which could lead to inaccurate status reporting in certain edge cases. By refining this logic, we ensure a more accurate and consistent representation of session states across all computers, ultimately improving the developer experience and overall system observability.

## 🧪 Test plan

- [x] Tested locally
- [x] All tests pass
- [x] Verified the fix works as expected

## 📝 Notes

This change is backward compatible and should not affect any existing functionality. It leverages the existing transcript reader to provide a more seamless experience.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
