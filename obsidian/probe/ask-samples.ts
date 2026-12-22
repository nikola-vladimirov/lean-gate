// Messages of @agentclientprotocol/claude-agent-acp 0.118.1, captured by probe/ask.mjs on 2026-12-22 with Claude Code 2.1.352, made neutral:
// paths, session and call ids replaced, long dashes made plain, account and usage messages left out. See docs/plans/5.0-probe-ask.md. Used by chat-map.test.ts.
export const samples = {
  "initialize": {
    "protocolVersion": 1,
    "clientCapabilities": {
      "fs": {
        "readTextFile": true,
        "writeTextFile": true
      },
      "subagents": {},
      "elicitation": {
        "form": {}
      }
    }
  },
  "elicitation": {
    "mode": "form",
    "sessionId": "session-1",
    "toolCallId": "call-1",
    "message": "Please answer the following questions.",
    "requestedSchema": {
      "type": "object",
      "properties": {
        "question_0": {
          "type": "string",
          "title": "Color",
          "description": "Which color?",
          "oneOf": [
            {
              "const": "Red",
              "title": "Red",
              "description": "warm"
            },
            {
              "const": "Blue",
              "title": "Blue",
              "description": "calm"
            }
          ]
        },
        "question_0_custom": {
          "type": "string",
          "title": "Other",
          "description": "Type your own answer, or add a note to the option you chose above (optional)."
        },
        "question_1": {
          "type": "array",
          "title": "Extras",
          "description": "Which extras?",
          "items": {
            "anyOf": [
              {
                "const": "Tagline",
                "title": "Tagline",
                "description": "Add a tagline"
              },
              {
                "const": "Border",
                "title": "Border",
                "description": "Add a border"
              }
            ]
          }
        },
        "question_1_custom": {
          "type": "string",
          "title": "Other",
          "description": "Type your own answer to add to your selection above (optional)."
        }
      }
    }
  },
  "answer": {
    "action": "accept",
    "content": {
      "question_0": "Blue",
      "question_1": [
        "Tagline",
        "Border"
      ],
      "question_1_custom": "a short slogan"
    }
  },
  "permission": {
    "toolCall": {
      "toolCallId": "call-2",
      "name": "Edit",
      "status": "pending",
      "rawInput": {
        "file_path": "C:\\work\\demo\\note.txt",
        "old_string": "hello",
        "new_string": "goodbye",
        "replace_all": false
      },
      "title": "Edit note.txt",
      "kind": "edit",
      "content": [
        {
          "type": "diff",
          "path": "C:\\work\\demo\\note.txt",
          "oldText": "hello",
          "newText": "goodbye"
        }
      ],
      "locations": [
        {
          "path": "C:\\work\\demo\\note.txt"
        }
      ]
    },
    "options": [
      {
        "optionId": "allow-once",
        "name": "Yes",
        "kind": "allow_once"
      },
      {
        "optionId": "reject",
        "name": "No",
        "kind": "reject_once"
      }
    ],
    "sessionId": "session-1"
  },
  "updates": [
    {
      "sessionId": "session-1",
      "update": {
        "toolCallId": "call-1",
        "sessionUpdate": "tool_call",
        "name": "AskUserQuestion",
        "rawInput": {},
        "status": "pending",
        "title": "Asking for your input",
        "kind": "other",
        "content": []
      }
    },
    {
      "sessionId": "session-1",
      "update": {
        "toolCallId": "call-1",
        "sessionUpdate": "tool_call_update",
        "rawInput": {
          "questions": [
            {
              "header": "Color",
              "question": "Which color?",
              "multiSelect": false,
              "options": [
                {
                  "label": "Red",
                  "description": "warm"
                },
                {
                  "label": "Blue",
                  "description": "calm"
                }
              ]
            },
            {
              "header": "Extras",
              "question": "Which extras?",
              "multiSelect": true,
              "options": [
                {
                  "label": "Tagline",
                  "description": "Add a tagline"
                },
                {
                  "label": "Border",
                  "description": "Add a border"
                }
              ]
            }
          ]
        },
        "content": [
          {
            "type": "content",
            "content": {
              "type": "text",
              "text": "Which color?"
            }
          },
          {
            "type": "content",
            "content": {
              "type": "text",
              "text": "Which extras?"
            }
          }
        ]
      }
    },
    {
      "sessionId": "session-1",
      "update": {
        "toolCallId": "call-1",
        "sessionUpdate": "tool_call_update",
        "status": "completed",
        "rawOutput": "The user answered: \"Which color?\"=\"Blue\", \"Which extras?\"=\"Tagline, Border, a short slogan\". Read the answers carefully - they may request clarification, changes, or that you not proceed - and follow what they actually say.",
        "content": [
          {
            "type": "content",
            "content": {
              "type": "text",
              "text": "The user answered: \"Which color?\"=\"Blue\", \"Which extras?\"=\"Tagline, Border, a short slogan\". Read the answers carefully - they may request clarification, changes, or that you not proceed - and follow what they actually say."
            }
          }
        ]
      }
    },
    {
      "sessionId": "session-1",
      "update": {
        "toolCallId": "call-2",
        "sessionUpdate": "tool_call",
        "name": "Edit",
        "rawInput": {},
        "status": "pending",
        "title": "Edit",
        "kind": "edit",
        "content": [],
        "locations": []
      }
    },
    {
      "sessionId": "session-1",
      "update": {
        "toolCallId": "call-2",
        "sessionUpdate": "tool_call_update",
        "rawInput": {
          "file_path": "C:\\work\\demo\\note.txt"
        },
        "title": "Edit note.txt",
        "locations": [
          {
            "path": "C:\\work\\demo\\note.txt"
          }
        ]
      }
    },
    {
      "sessionId": "session-1",
      "update": {
        "toolCallId": "call-2",
        "sessionUpdate": "tool_call_update",
        "rawInput": {
          "replace_all": false,
          "file_path": "C:\\work\\demo\\note.txt",
          "old_string": "hello",
          "new_string": "goodbye"
        },
        "content": [
          {
            "type": "diff",
            "path": "C:\\work\\demo\\note.txt",
            "oldText": "hello",
            "newText": "goodbye"
          }
        ]
      }
    },
    {
      "sessionId": "session-1",
      "update": {
        "toolCallId": "call-2",
        "sessionUpdate": "tool_call_update",
        "content": [
          {
            "type": "diff",
            "path": "C:\\work\\demo\\note.txt",
            "oldText": "hello world\nsecond line",
            "newText": "goodbye world\nsecond line"
          }
        ],
        "locations": [
          {
            "path": "C:\\work\\demo\\note.txt",
            "line": 1
          }
        ]
      }
    },
    {
      "sessionId": "session-1",
      "update": {
        "toolCallId": "call-2",
        "sessionUpdate": "tool_call_update",
        "status": "completed",
        "rawOutput": "The file C:\\work\\demo\\note.txt has been updated successfully. (file state is current in your context - no need to Read it back)"
      }
    },
    {
      "sessionId": "session-1",
      "update": {
        "sessionUpdate": "subagent_update",
        "sessionId": "subagent-1",
        "title": "Read note first word",
        "description": "general-purpose",
        "capabilities": {
          "cancel": {}
        },
        "state": {
          "state": "running"
        }
      }
    },
    {
      "sessionId": "session-1",
      "update": {
        "sessionUpdate": "session_message",
        "messageId": "call-3",
        "senderSessionId": "session-1",
        "recipientSessionId": "subagent-1",
        "content": [
          {
            "type": "text",
            "text": "Read note.txt in this folder and reply with its first word only."
          }
        ],
        "recipientMessageId": "call-3"
      }
    },
    {
      "sessionId": "subagent-1",
      "update": {
        "sessionUpdate": "session_message",
        "messageId": "call-3",
        "senderSessionId": "session-1",
        "recipientSessionId": "subagent-1",
        "content": [
          {
            "type": "text",
            "text": "Read note.txt in this folder and reply with its first word only."
          }
        ],
        "senderMessageId": "call-3"
      }
    },
    {
      "sessionId": "subagent-1",
      "update": {
        "toolCallId": "call-4",
        "sessionUpdate": "tool_call",
        "name": "Read",
        "rawInput": {
          "file_path": "C:\\work\\demo\\note.txt"
        },
        "status": "pending",
        "title": "Read note.txt",
        "kind": "read",
        "content": [],
        "locations": [
          {
            "path": "C:\\work\\demo\\note.txt",
            "line": 1
          }
        ]
      }
    },
    {
      "sessionId": "subagent-1",
      "update": {
        "toolCallId": "call-4",
        "sessionUpdate": "tool_call_update",
        "status": "completed",
        "rawOutput": "1\tgoodbye world\n2\tsecond line\n3\t",
        "content": [
          {
            "type": "content",
            "content": {
              "type": "text",
              "text": "```\n1\tgoodbye world\n2\tsecond line\n3\t\n```"
            }
          }
        ]
      }
    },
    {
      "sessionId": "subagent-1",
      "update": {
        "sessionUpdate": "agent_message_chunk",
        "content": {
          "type": "text",
          "text": "goodbye\n\nNothing skipped. The file also has a second line, which I didn't report."
        },
        "messageId": "msg_011CiGvTFnyhZ192mM53LY5v"
      }
    },
    {
      "sessionId": "session-1",
      "update": {
        "sessionUpdate": "subagent_update",
        "sessionId": "subagent-1",
        "state": {
          "state": "idle",
          "stopReason": "end_turn"
        }
      }
    },
    {
      "sessionId": "session-1",
      "update": {
        "toolCallId": "call-5",
        "sessionUpdate": "tool_call",
        "name": "Bash",
        "rawInput": {},
        "status": "pending",
        "title": "Terminal",
        "kind": "execute",
        "content": []
      }
    },
    {
      "sessionId": "session-1",
      "update": {
        "toolCallId": "call-5",
        "sessionUpdate": "tool_call_update",
        "rawInput": {
          "command": "echo done"
        },
        "title": "echo done"
      }
    },
    {
      "sessionId": "session-1",
      "update": {
        "toolCallId": "call-5",
        "sessionUpdate": "tool_call_update",
        "rawInput": {
          "command": "echo done",
          "description": "Run echo done"
        },
        "content": [
          {
            "type": "content",
            "content": {
              "type": "text",
              "text": "Run echo done"
            }
          }
        ]
      }
    },
    {
      "sessionId": "session-1",
      "update": {
        "toolCallId": "call-5",
        "sessionUpdate": "tool_call_update",
        "status": "completed",
        "rawOutput": "done",
        "content": [
          {
            "type": "content",
            "content": {
              "type": "text",
              "text": "```console\ndone\n```"
            }
          }
        ]
      }
    }
  ],
  "plan": [
    {
      "sessionId": "session-2",
      "update": {
        "sessionUpdate": "plan",
        "entries": [
          {
            "content": "Read",
            "status": "pending",
            "priority": "medium"
          }
        ]
      }
    },
    {
      "sessionId": "session-2",
      "update": {
        "sessionUpdate": "plan",
        "entries": [
          {
            "content": "Read",
            "status": "pending",
            "priority": "medium"
          },
          {
            "content": "Report",
            "status": "pending",
            "priority": "medium"
          }
        ]
      }
    },
    {
      "sessionId": "session-2",
      "update": {
        "sessionUpdate": "plan",
        "entries": [
          {
            "content": "Read",
            "status": "completed",
            "priority": "medium"
          },
          {
            "content": "Report",
            "status": "pending",
            "priority": "medium"
          }
        ]
      }
    }
  ]
} as const
