// Messages of @agentclientprotocol/claude-agent-acp 0.118.1 for background commands and agents, captured by probe/running.mjs on
// 2026-12-24, made neutral: ids and paths replaced, prompts, timings and usage left out. sdk: the params of _claude/sdkMessage;
// update: the params of session/update. Used by running.test.ts.
export const samples = {
  "main": [
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_started",
          "task_id": "task-1",
          "tool_use_id": "call-1",
          "description": "node wait.mjs 25 0 bgok",
          "is_backgrounded": true,
          "task_type": "local_bash",
          "session_id": "session-1"
        }
      }
    },
    {
      "update": {
        "sessionId": "session-1",
        "update": {
          "sessionUpdate": "tool_call_update",
          "toolCallId": "call-1",
          "_meta": {
            "claudeCode": {
              "toolResponse": {
                "backgroundTaskId": "task-1",
                "backgroundOutputPath": "C:\\tmp\\tasks\\task-1.output"
              }
            }
          }
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_started",
          "task_id": "task-2",
          "tool_use_id": "call-2",
          "description": "node wait.mjs 8 1 bgfail",
          "is_backgrounded": true,
          "task_type": "local_bash",
          "session_id": "session-1"
        }
      }
    },
    {
      "update": {
        "sessionId": "session-1",
        "update": {
          "sessionUpdate": "tool_call_update",
          "toolCallId": "call-2",
          "_meta": {
            "claudeCode": {
              "toolResponse": {
                "backgroundTaskId": "task-2",
                "backgroundOutputPath": "C:\\tmp\\tasks\\task-2.output"
              }
            }
          }
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_started",
          "task_id": "task-3",
          "tool_use_id": "call-3",
          "description": "slow reply",
          "subagent_type": "general-purpose",
          "is_backgrounded": true,
          "task_type": "local_agent",
          "prompt": "the prompt the agent was given",
          "accepts_messages": true,
          "wakes_on_message": true,
          "session_id": "session-1"
        }
      }
    },
    {
      "update": {
        "sessionId": "session-1",
        "update": {
          "sessionUpdate": "subagent_update",
          "sessionId": "task-3",
          "title": "slow reply",
          "description": "general-purpose",
          "capabilities": {
            "cancel": {}
          },
          "state": {
            "state": "running"
          }
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_started",
          "task_id": "task-4",
          "tool_use_id": "call-4",
          "description": "stop me",
          "subagent_type": "general-purpose",
          "is_backgrounded": true,
          "task_type": "local_agent",
          "prompt": "the prompt the agent was given",
          "accepts_messages": true,
          "wakes_on_message": true,
          "session_id": "session-1"
        }
      }
    },
    {
      "update": {
        "sessionId": "session-1",
        "update": {
          "sessionUpdate": "subagent_update",
          "sessionId": "task-4",
          "title": "stop me",
          "description": "general-purpose",
          "capabilities": {
            "cancel": {}
          },
          "state": {
            "state": "running"
          }
        }
      }
    },
    {
      "update": {
        "sessionId": "session-1",
        "update": {
          "sessionUpdate": "subagent_update",
          "sessionId": "task-3",
          "state": {
            "state": "requires_action"
          }
        }
      }
    },
    {
      "update": {
        "sessionId": "session-1",
        "update": {
          "sessionUpdate": "subagent_update",
          "sessionId": "task-3",
          "state": {
            "state": "running"
          }
        }
      }
    },
    {
      "update": {
        "sessionId": "session-1",
        "update": {
          "sessionUpdate": "subagent_update",
          "sessionId": "task-4",
          "state": {
            "state": "requires_action"
          }
        }
      }
    },
    {
      "update": {
        "sessionId": "session-1",
        "update": {
          "sessionUpdate": "subagent_update",
          "sessionId": "task-4",
          "state": {
            "state": "running"
          }
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_started",
          "task_id": "task-5",
          "owned_by_subagent": true,
          "tool_use_id": "call-5",
          "description": "node wait.mjs 20 0 sub1",
          "is_backgrounded": false,
          "parent_task_id": "task-3",
          "task_type": "local_bash",
          "session_id": "session-1"
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_started",
          "task_id": "task-6",
          "owned_by_subagent": true,
          "tool_use_id": "call-6",
          "description": "node wait.mjs 90 0 sub2",
          "is_backgrounded": false,
          "parent_task_id": "task-4",
          "task_type": "local_bash",
          "session_id": "session-1"
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_updated",
          "task_id": "task-4",
          "patch": {
            "status": "killed"
          },
          "session_id": "session-1"
        }
      }
    },
    {
      "update": {
        "sessionId": "session-1",
        "update": {
          "sessionUpdate": "subagent_update",
          "sessionId": "task-4",
          "state": {
            "state": "idle",
            "stopReason": "cancelled"
          }
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_notification",
          "task_id": "task-4",
          "tool_use_id": "call-4",
          "status": "stopped",
          "output_file": "C:\\tmp\\tasks\\task-4.output",
          "summary": "stop me",
          "session_id": "session-1"
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_notification",
          "task_id": "task-6",
          "owned_by_subagent": true,
          "tool_use_id": "call-6",
          "status": "stopped",
          "output_file": "",
          "summary": "node wait.mjs 90 0 sub2",
          "session_id": "session-1"
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_updated",
          "task_id": "task-2",
          "patch": {
            "status": "failed"
          },
          "session_id": "session-1"
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_notification",
          "task_id": "task-2",
          "tool_use_id": "call-2",
          "status": "failed",
          "output_file": "C:\\tmp\\tasks\\task-2.output",
          "summary": "Background command \"node wait.mjs 8 1 bgfail\" failed with exit code 1",
          "session_id": "session-1"
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_notification",
          "task_id": "task-5",
          "owned_by_subagent": true,
          "tool_use_id": "call-5",
          "status": "completed",
          "output_file": "",
          "summary": "node wait.mjs 20 0 sub1",
          "session_id": "session-1"
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_updated",
          "task_id": "task-3",
          "patch": {
            "status": "completed"
          },
          "session_id": "session-1"
        }
      }
    },
    {
      "update": {
        "sessionId": "session-1",
        "update": {
          "sessionUpdate": "subagent_update",
          "sessionId": "task-3",
          "state": {
            "state": "idle",
            "stopReason": "end_turn"
          }
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_notification",
          "task_id": "task-3",
          "tool_use_id": "call-3",
          "status": "completed",
          "output_file": "C:\\tmp\\tasks\\task-3.output",
          "summary": "done",
          "summary_is_report": true,
          "report_message_uuids": [
            "915d8e5b-3380-4c7d-9eb5-1ed2a78124f8"
          ],
          "session_id": "session-1"
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_updated",
          "task_id": "task-1",
          "patch": {
            "status": "completed"
          },
          "session_id": "session-1"
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-1",
        "message": {
          "type": "system",
          "subtype": "task_notification",
          "task_id": "task-1",
          "tool_use_id": "call-1",
          "status": "completed",
          "output_file": "C:\\tmp\\tasks\\task-1.output",
          "summary": "Background command \"node wait.mjs 25 0 bgok\" completed (exit code 0)",
          "session_id": "session-1"
        }
      }
    }
  ],
  "agents": {
    "replayed": [
      {
        "update": {
          "sessionId": "session-1",
          "update": {
            "sessionUpdate": "subagent_update",
            "sessionId": "task-3",
            "title": "slow reply",
            "description": "general-purpose",
            "state": {
              "state": "running"
            }
          }
        }
      },
      {
        "update": {
          "sessionId": "session-1",
          "update": {
            "sessionUpdate": "subagent_update",
            "sessionId": "task-4",
            "title": "stop me",
            "description": "general-purpose",
            "state": {
              "state": "running"
            }
          }
        }
      },
      {
        "update": {
          "sessionId": "session-1",
          "update": {
            "sessionUpdate": "subagent_update",
            "sessionId": "task-4",
            "state": {
              "state": "idle",
              "stopReason": "cancelled"
            }
          }
        }
      },
      {
        "update": {
          "sessionId": "session-1",
          "update": {
            "sessionUpdate": "subagent_update",
            "sessionId": "task-3",
            "state": {
              "state": "idle",
              "stopReason": "end_turn"
            }
          }
        }
      }
    ],
    "after": [
      {
        "update": {
          "sessionId": "session-1",
          "update": {
            "sessionUpdate": "subagent_update",
            "sessionId": "task-3",
            "state": {
              "state": "idle",
              "stopReason": "end_turn"
            }
          }
        }
      },
      {
        "update": {
          "sessionId": "session-1",
          "update": {
            "sessionUpdate": "subagent_update",
            "sessionId": "task-4",
            "state": {
              "state": "idle",
              "stopReason": "cancelled"
            }
          }
        }
      }
    ]
  },
  "unfinished": {
    "replayed": [],
    "after": [
      {
        "sdk": {
          "sessionId": "session-3",
          "message": {
            "type": "system",
            "subtype": "task_notification",
            "task_id": "task-8",
            "tool_use_id": "call-8",
            "status": "stopped",
            "reason": "unfinished_at_resume",
            "output_file": "",
            "summary": "Background shell command didn't finish before the previous session ended",
            "session_id": "session-3"
          }
        }
      }
    ]
  },
  "askedToStop": [
    {
      "sdk": {
        "sessionId": "session-2",
        "message": {
          "type": "system",
          "subtype": "task_started",
          "task_id": "task-7",
          "tool_use_id": "call-7",
          "description": "node wait.mjs 90 0 askstop",
          "is_backgrounded": true,
          "task_type": "local_bash",
          "session_id": "session-2"
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-2",
        "message": {
          "type": "system",
          "subtype": "task_updated",
          "task_id": "task-7",
          "patch": {
            "status": "killed"
          },
          "session_id": "session-2"
        }
      }
    },
    {
      "sdk": {
        "sessionId": "session-2",
        "message": {
          "type": "system",
          "subtype": "task_notification",
          "task_id": "task-7",
          "tool_use_id": "call-7",
          "status": "stopped",
          "output_file": "C:\\tmp\\tasks\\task-7.output",
          "summary": "node wait.mjs 90 0 askstop",
          "session_id": "session-2"
        }
      }
    }
  ]
}
