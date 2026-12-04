import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
V = "/Users/alice/src/github.com/alice/dots/claude/plugins/agent-workflow/skills/visualization"
sys.path[:0] = [V + "/scripts", V + "/patterns"]
