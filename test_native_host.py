import base64
import io
import json
import tempfile
import unittest
from email.message import Message
from pathlib import Path
from unittest.mock import patch

import native_host


class EventStream(io.BytesIO):
    def __init__(self, payload):
        super().__init__(payload)
        self.headers = Message()
        self.headers["Content-Type"] = "text/event-stream; charset=utf-8"


class GatewayTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.library = self.root / "configLibrary"
        self.library.mkdir()
        profile = "10000000-0000-4000-8000-000000000000"
        (self.library / "_meta.json").write_text(json.dumps({"appliedId": profile}))
        self.profile_file = self.library / f"{profile}.json"
        self.config = {
            "inferenceProvider": "gateway",
            "inferenceGatewayBaseUrl": "http://127.0.0.1:7878",
            "inferenceGatewayApiKey": "fixture-only",
            "inferenceModels": [{"name": "test-model", "labelOverride": "测试模型"}],
        }
        self.profile_file.write_text(json.dumps(self.config))

    def make_client(self):
        account = "abcdef12-0000-4000-8000-000000000000"
        (self.root / "config.json").write_text(json.dumps({"lastKnownAccountUuid": account}))
        stale = self.root / "local-agent-mode-sessions/99999999/00000000"
        stale.mkdir(parents=True)
        (stale / "spaces.json").write_text(json.dumps({"spaces": [{"id": "old", "name": "Other account", "folders": []}]}))
        folder = self.root / "local-agent-mode-sessions/abcdef12/0f0f0f0f"
        project = self.root / "work/demo"
        (project / "src").mkdir(parents=True)
        (project / "node_modules/pkg").mkdir(parents=True)
        (project / "README.md").write_text("# Demo")
        (project / "src/app.py").write_text("print('hi')")
        (project / ".env").write_text("TOKEN=fixture")
        (project / "node_modules/pkg/index.js").write_text("ignored")
        folder.mkdir(parents=True)
        (folder / "spaces.json").write_text(json.dumps({"spaces": [
            {"id": "p1", "name": "Demo", "folders": [{"path": str(project)}, {"path": str(self.root / "gone")}],
             "instructions": "Answer in haiku.", "updatedAt": 2},
        ]}))
        plugins = folder / "cowork_plugins"
        skill = plugins / "marketplaces/market/writer/skills/tone"
        skill.mkdir(parents=True)
        (skill / "SKILL.md").write_text("---\nname: tone\ndescription: Keep a calm tone.\n---\nUse short sentences.")
        (plugins / "marketplaces/market/.claude-plugin").mkdir(parents=True)
        (plugins / "marketplaces/market/.claude-plugin/marketplace.json").write_text(
            json.dumps({"plugins": [{"name": "writer", "source": "./writer"}]}))
        (plugins / "installed_plugins.json").write_text(json.dumps({"plugins": {"writer@market": [{}]}}))

    def test_catalog_finds_current_account_without_fixed_ids(self):
        self.make_client()
        [result] = native_host.handle({"op": "catalog"}, self.library)
        self.assertEqual([project["name"] for project in result["projects"]], ["Demo"])
        self.assertEqual(result["plugins"][0]["skills"], [
            {"id": "writer/tone", "name": "tone", "description": "Keep a calm tone."},
        ])

    def test_project_reads_text_and_skips_secrets_and_build_folders(self):
        self.make_client()
        [result] = native_host.handle({"op": "project", "id": "p1"}, self.library)
        self.assertEqual([item["path"] for item in result["files"]], ["demo/README.md", "demo/src/app.py"])
        self.assertNotIn("demo/.env", result["tree"])
        self.assertEqual(result["missing"], [str(self.root / "gone")])

    def test_project_follows_gitignore_and_skips_unchanged_files(self):
        self.make_client()
        project = self.root / "work/demo"
        (project / ".gitignore").write_text("*.log\nassets/\n!keep.log\n")
        (project / "debug.log").write_text("noise")
        (project / "keep.log").write_text("keep")
        (project / "assets").mkdir()
        (project / "assets/big.txt").write_text("skip me")
        [first] = native_host.handle({"op": "project", "id": "p1"}, self.library)
        paths = [item["path"] for item in first["files"]]
        self.assertIn("demo/keep.log", paths)
        self.assertNotIn("demo/debug.log", paths)
        self.assertFalse(any(path.startswith("demo/assets/") for path in first["tree"]))
        sent = {item["path"]: item["stamp"] for item in first["files"]}
        [second] = native_host.handle({"op": "project", "id": "p1", "skip": sent}, self.library)
        self.assertEqual(second["files"], [])
        self.assertEqual(sorted(second["unchanged"]), sorted(sent))

    def test_catalog_marks_starred_and_unreadable_projects(self):
        self.make_client()
        (self.root / "claude_desktop_config.json").write_text(json.dumps(
            {"preferences": {"epitaxyPrefs": {"starred-cowork-spaces": ["p1"]}}}))
        [result] = native_host.handle({"op": "catalog"}, self.library)
        project = result["projects"][0]
        self.assertTrue(project["starred"])
        self.assertTrue(project["hasInstructions"])
        self.assertEqual(project["folderStates"], ["ok", "missing"])

    def test_chat_adds_selected_skills_and_project_instructions(self):
        self.make_client()
        stream = EventStream(b'data: {"type":"message_stop"}\n\n')
        with patch.object(native_host, "open_gateway", return_value=stream) as gateway:
            list(native_host.handle({
                "op": "chat", "model": "test-model", "skills": ["writer/tone"], "projects": ["p1"],
                "messages": [{"role": "user", "content": "hi"}],
            }, self.library))
        system = json.loads(gateway.call_args.args[3])["system"]
        self.assertIn("Use short sentences.", system)
        self.assertIn("Answer in haiku.", system)

    def test_unknown_skill_is_rejected(self):
        self.make_client()
        with self.assertRaisesRegex(native_host.GatewayError, "skill_gone"):
            list(native_host.handle({
                "op": "chat", "model": "test-model", "skills": ["../../etc/passwd"],
                "messages": [{"role": "user", "content": "hi"}],
            }, self.library))

    def make_code_home(self):
        home = self.root / "home"
        code = home / ".claude"
        repo = home / "src/app"
        repo.mkdir(parents=True)
        (repo / "main.py").write_text("print('code')")
        (code / "projects/-src-app").mkdir(parents=True)
        (code / "projects/-src-app/s.jsonl").write_text(json.dumps({"type": "user", "cwd": str(repo)}) + "\n")
        (code / "projects/-tmp").mkdir(parents=True)
        (code / "projects/-tmp/s.jsonl").write_text(json.dumps({"cwd": "/private/tmp/x"}) + "\n")
        (code / "skills/review").mkdir(parents=True)
        (code / "skills/review/SKILL.md").write_text(
            "---\nname: review\ndescription: >-\n  Review code\n  carefully.\n---\nREVIEW-MARKER")
        plugin = home / "cache/tools"
        (plugin / "skills/lint").mkdir(parents=True)
        (plugin / "skills/lint/SKILL.md").write_text("---\nname: lint\n---\nLINT")
        (code / "plugins").mkdir()
        (code / "plugins/installed_plugins.json").write_text(json.dumps({"plugins": {
            "tools@market": [{"installPath": str(plugin)}],
            "off@market": [{"installPath": str(plugin)}],
        }}))
        (code / "settings.json").write_text(json.dumps({"enabledPlugins": {"off@market": False}}))
        (home / ".claude.json").write_text(json.dumps({"projects": {str(repo): {}, str(home): {}}}))
        return home, repo

    def test_code_mode_reads_claude_code_projects_and_skills(self):
        home, repo = self.make_code_home()
        with patch.dict("os.environ", {"HOME": str(home)}, clear=False), \
                patch.object(native_host.Path, "home", return_value=home):
            [result] = native_host.handle({"op": "catalog", "mode": "code"}, self.library)
            self.assertEqual([item["folders"] for item in result["projects"]], [[str(repo)]])
            groups = {plugin["name"]: plugin["skills"] for plugin in result["plugins"]}
            self.assertEqual(sorted(groups), ["personal", "tools"])
            self.assertEqual(groups["personal"][0]["description"], "Review code carefully.")
            stream = EventStream(b'data: {"type":"message_stop"}\n\n')
            with patch.object(native_host, "open_gateway", return_value=stream) as gateway:
                list(native_host.handle({
                    "op": "chat", "mode": "code", "model": "test-model", "skills": ["personal/review"],
                    "messages": [{"role": "user", "content": "hi"}],
                }, self.library))
            system = json.loads(gateway.call_args.args[3])["system"]
            self.assertIn("REVIEW-MARKER", system)
            self.assertIn("Code mode", system)

    def test_errors_follow_requested_language(self):
        self.assertEqual(native_host.localize("stream_ended", "en"), "The Gateway stream ended early.")
        self.assertEqual(native_host.localize("http_error", "zh", code=502), "Gateway 返回 HTTP 502，请检查服务、权限或模型。")

    def test_models_come_from_applied_profile(self):
        self.assertEqual(list(native_host.handle({"op": "models"}, self.library)), [
            {"type": "models", "models": [{"id": "test-model", "label": "测试模型"}]},
        ])

    def test_chats_stream_deltas_and_keep_the_selected_model(self):
        messages = [{"role": "user", "content": "你好"}]
        stream = EventStream(
            'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"你好"}}\r\n\r\n'
            'data: {"type":"message_stop"}\n\n'.encode(),
        )
        with patch.object(native_host, "open_gateway", return_value=stream) as gateway:
            self.assertEqual(list(native_host.handle({
                "op": "chat", "model": "test-model", "messages": messages,
            }, self.library)), [{"type": "delta", "text": "你好"}, {"type": "done"}])
        address, headers, endpoint, body = gateway.call_args.args
        self.assertEqual(address, "http://127.0.0.1:7878")
        self.assertEqual(headers["Authorization"], "Bearer fixture-only")
        self.assertEqual(endpoint, "/v1/messages")
        self.assertEqual(json.loads(body)["messages"], messages)
        self.assertEqual(json.loads(body)["model"], "test-model")

    def test_truncated_stream_reports_failure(self):
        with self.assertRaisesRegex(native_host.GatewayError, "stream_ended"):
            list(native_host.stream_events(EventStream(b"data: {\"type\":\"ping\"}\n\n")))

    def test_current_screenshot_is_sent_as_a_jpeg_content_block(self):
        screenshot = base64.b64encode(b"\xff\xd8\xfffixture\xff\xd9").decode()
        messages = [
            {"role": "user", "content": "Earlier question"},
            {"role": "assistant", "content": "Earlier reply"},
            {"role": "user", "content": "What is visible?", "screenshot": screenshot},
        ]
        with patch.object(native_host, "open_gateway", return_value=EventStream(b'data: {"type":"message_stop"}\n\n')) as gateway:
            self.assertEqual(list(native_host.handle({"op": "chat", "model": "test-model", "messages": messages}, self.library)), [{"type": "done"}])
        outgoing = json.loads(gateway.call_args.args[3])["messages"]
        self.assertEqual(outgoing[:2], messages[:2])
        self.assertEqual(outgoing[2]["content"], [
            {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": screenshot}},
            {"type": "text", "text": "What is visible?"},
        ])

    def test_rejects_invalid_oversize_and_previous_screenshots(self):
        for data in (None, "not base64", "YWJj", "A" * (native_host.MAX_SCREENSHOT + 1)):
            with self.subTest(size=len(data) if isinstance(data, str) else None), self.assertRaisesRegex(native_host.GatewayError, "bad_messages"):
                native_host.chat_messages([{"role": "user", "content": "Capture", "screenshot": data}])
        with self.assertRaisesRegex(native_host.GatewayError, "bad_messages"):
            native_host.chat_messages([
                {"role": "user", "content": "Earlier", "screenshot": "/9j//9k="},
                {"role": "assistant", "content": "Reply"},
                {"role": "user", "content": "Current"},
            ])

    def test_reject_gateway_override_in_request(self):
        with patch.object(native_host, "open_gateway") as gateway:
            with self.assertRaisesRegex(native_host.GatewayError, "model_gone"):
                list(native_host.handle({
                    "op": "chat", "model": "other", "address": "https://example.org",
                    "messages": [{"role": "user", "content": "test"}],
                }, self.library))
            gateway.assert_not_called()

    def test_reject_non_local_gateway(self):
        self.config["inferenceGatewayBaseUrl"] = "https://example.org"
        self.profile_file.write_text(json.dumps(self.config))
        with self.assertRaisesRegex(native_host.GatewayError, "local_only"):
            native_host.load_profile(self.library)


if __name__ == "__main__":
    unittest.main()
