import sys
from pathlib import Path

# Ajoute ops/telegram-bridge dans le chemin de recherche Python
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest
from fastapi.testclient import TestClient

from app import main

OWNER = 1111
SECRET = "test-webhook-secret"


class FakeResponse:
    def __init__(self, status_code: int, data: dict | None = None):
        self.status_code = status_code
        self._data = data or {}

    def json(self):
        return self._data


@pytest.fixture
def calls(monkeypatch):
    """Remplace Telegram et GitHub par des faux qui enregistrent les appels."""
    recorded = {"telegram": [], "github": []}

    def fake_telegram(method, payload):
        recorded["telegram"].append((method, payload))
        return {}

    def fake_github(method, path, payload=None):
        recorded["github"].append((method, path, payload))
        if method == "POST" and path == "/issues":
            return FakeResponse(201, {"number": 42, "html_url": "https://github.com/o/r/issues/42"})
        if method == "POST" and path.endswith("/comments"):
            return FakeResponse(201)
        if method == "POST" and path.endswith("/labels"):
            return FakeResponse(200)
        return FakeResponse(404)

    monkeypatch.setattr(main, "telegram", fake_telegram)
    monkeypatch.setattr(main, "github", fake_github)
    monkeypatch.setenv("TELEGRAM_WEBHOOK_SECRET", SECRET)
    monkeypatch.setenv("TELEGRAM_OWNER_ID", str(OWNER))
    return recorded


client = TestClient(main.app)


def post(update, secret=SECRET):
    return client.post("/webhook", json=update, headers={"X-Telegram-Bot-Api-Secret-Token": secret})


def message(text, user=OWNER, reply_to=None):
    msg = {"chat": {"id": user}, "from": {"id": user}, "text": text}
    if reply_to:
        msg["reply_to_message"] = {"text": reply_to}
    return {"message": msg}


def sent_texts(calls):
    return [p["text"] for m, p in calls["telegram"] if m == "sendMessage"]


def test_health():
    assert client.get("/health").json() == {"status": "OK"}


def test_wrong_secret_is_rejected(calls):
    assert post(message("bonjour"), secret="mauvais").status_code == 403
    assert calls["github"] == []


def test_stranger_is_ignored(calls):
    assert post(message("supprime tout", user=9999)).status_code == 200
    assert calls["github"] == []
    assert calls["telegram"] == []


def test_message_creates_issue_without_label(calls):
    post(message("Route /items\nLister les éléments\nCritère : 200"))
    method, path, payload = calls["github"][0]
    assert (method, path) == ("POST", "/issues")
    assert payload["title"] == "Route /items"
    assert "Lister les éléments" in payload["body"]
    assert "labels" not in payload
    send_payload = [p for m, p in calls["telegram"] if m == "sendMessage"][0]
    button = send_payload["reply_markup"]["inline_keyboard"][0][0]
    assert button["callback_data"] == "launch:42"


def test_launch_button_sets_label(calls):
    post({"callback_query": {"id": "cb1", "from": {"id": OWNER}, "data": "launch:42",
                             "message": {"chat": {"id": OWNER}}}})
    assert ("DELETE", "/issues/42/labels/ai-dev", None) in calls["github"]
    assert ("POST", "/issues/42/labels", {"labels": ["ai-dev"]}) in calls["github"]
    assert any("Agent lancé sur #42" in t for t in sent_texts(calls))


def test_launch_button_from_stranger_is_ignored(calls):
    post({"callback_query": {"id": "cb1", "from": {"id": 9999}, "data": "launch:42",
                             "message": {"chat": {"id": 9999}}}})
    assert calls["github"] == []


def test_reply_command_comments_issue(calls):
    post(message("/r 7 Oui, en français"))
    method, path, payload = calls["github"][0]
    assert (method, path) == ("POST", "/issues/7/comments")
    assert payload["body"].startswith("Oui, en français")


def test_reply_to_notification_comments_issue(calls):
    post(message("Utilise le vouvoiement", reply_to="❓ #12 : l'orchestrateur a des questions"))
    method, path, _ = calls["github"][0]
    assert (method, path) == ("POST", "/issues/12/comments")


@pytest.mark.parametrize("value", ["", "0"])
def test_unconfigured_owner_only_gives_id(calls, monkeypatch, value):
    monkeypatch.setenv("TELEGRAM_OWNER_ID", value)
    post(message("bonjour", user=5555))
    assert calls["github"] == []
    assert "5555" in sent_texts(calls)[0]


# ---------------------------------------------------------------------------
# Interrupteur de l'environnement dev
# ---------------------------------------------------------------------------
@pytest.fixture
def cloud(calls, monkeypatch):
    """Faux Google Cloud : garde l'état des services et de la base, enregistre les appels."""
    state = {
        "my-api": {"name": "my-api", "ingress": "INGRESS_TRAFFIC_ALL", "template": {}},
        "my-web-app": {"name": "my-web-app", "ingress": "INGRESS_TRAFFIC_ALL", "template": {}},
        "my-api-worker": {
            "name": "my-api-worker",
            "ingress": "INGRESS_TRAFFIC_INTERNAL_ONLY",
            "template": {"scaling": {"minInstanceCount": 1, "maxInstanceCount": 1}},
        },
        "sql": {"state": "RUNNABLE", "settings": {"activationPolicy": "ALWAYS"}},
        "calls": [],
        "refuse": set(),
    }

    def fake_gcp(method, url, payload=None):
        state["calls"].append((method, url, payload))
        key = "sql" if "sqladmin" in url else url.rsplit("/", 1)[1]
        if key in state["refuse"]:
            return FakeResponse(403)
        if method == "GET":
            return FakeResponse(200, state[key])
        if key == "sql":
            state["sql"]["settings"].update(payload["settings"])
        else:
            state[key] = payload
        return FakeResponse(200, {"name": "operations/1"})

    monkeypatch.setattr(main, "gcp", fake_gcp)
    monkeypatch.setenv("GCP_PROJECT_ID", "kitchn-dev")
    monkeypatch.setenv("GCP_REGION", "europe-west9")
    monkeypatch.setenv("SQL_INSTANCE", "monapp-dev-db")
    return state


def press(data, user=OWNER):
    return post({"callback_query": {"id": "cb", "from": {"id": user}, "data": data,
                                    "message": {"chat": {"id": user}}}})


def test_shutdown_asks_confirmation_first(cloud, calls):
    post(message("/shutdown"))
    assert cloud["calls"] == []
    payload = [p for m, p in calls["telegram"] if m == "sendMessage"][0]
    assert payload["reply_markup"]["inline_keyboard"][0][0]["callback_data"] == "power:off"
    press("power:cancel")
    assert cloud["calls"] == []
    assert "annulé" in sent_texts(calls)[-1]


def test_shutdown_closes_access_stops_worker_and_database(cloud, calls):
    press("power:off")
    assert cloud["my-api"]["ingress"] == "INGRESS_TRAFFIC_INTERNAL_ONLY"
    assert cloud["my-web-app"]["ingress"] == "INGRESS_TRAFFIC_INTERNAL_ONLY"
    assert cloud["my-api-worker"]["template"]["scaling"] == {"minInstanceCount": 0, "maxInstanceCount": 1}
    assert cloud["sql"]["settings"]["activationPolicy"] == "NEVER"
    # L'accès public est coupé avant le reste
    patches = [url.rsplit("/", 1)[1] for method, url, _ in cloud["calls"] if method == "PATCH"]
    assert patches == ["my-api", "my-web-app", "my-api-worker", "monapp-dev-db"]
    assert "éteint" in sent_texts(calls)[-1]


def test_start_all_reopens_everything_database_first(cloud, calls):
    press("power:off")
    cloud["calls"].clear()
    post(message("/start_all"))
    assert cloud["sql"]["settings"]["activationPolicy"] == "ALWAYS"
    assert cloud["my-api-worker"]["template"]["scaling"]["minInstanceCount"] == 1
    assert cloud["my-api"]["ingress"] == "INGRESS_TRAFFIC_ALL"
    assert cloud["my-web-app"]["ingress"] == "INGRESS_TRAFFIC_ALL"
    patches = [url.rsplit("/", 1)[1] for method, url, _ in cloud["calls"] if method == "PATCH"]
    assert patches == ["monapp-dev-db", "my-api-worker", "my-api", "my-web-app"]


@pytest.mark.parametrize("text", ["/start-all", "/startall", "/start_all@kitchn_bot"])
def test_start_all_variants_are_not_help(cloud, calls, text):
    post(message(text))
    assert any(method == "PATCH" for method, _, _ in cloud["calls"])
    assert "rallumage" in sent_texts(calls)[-1]


def test_status_reports_each_part(cloud, calls):
    post(message("/etat"))
    text = sent_texts(calls)[-1]
    assert "🟢 my-api : accessible" in text
    assert "🟢 my-api-worker : 1 instance(s) minimum" in text
    assert "🟢 base : RUNNABLE" in text
    assert not any(method == "PATCH" for method, _, _ in cloud["calls"])


def test_partial_failure_is_reported(cloud, calls):
    cloud["refuse"].add("my-web-app")
    press("power:off")
    text = sent_texts(calls)[-1]
    assert text.startswith("⚠️ Arrêt incomplet")
    assert "⛔ my-web-app" in text
    # Le reste est quand même éteint
    assert cloud["sql"]["settings"]["activationPolicy"] == "NEVER"


def test_power_commands_ignored_for_stranger(cloud, calls):
    press("power:off", user=9999)
    post(message("/start_all", user=9999))
    assert cloud["calls"] == []


def test_power_not_configured(cloud, calls, monkeypatch):
    monkeypatch.delenv("SQL_INSTANCE")
    press("power:off")
    assert cloud["calls"] == []
    assert "non configuré" in sent_texts(calls)[-1]


def test_start_still_shows_help(calls):
    post(message("/start"))
    assert "Envoie-moi une tâche" in sent_texts(calls)[0]


# ---------------------------------------------------------------------------
# Alertes Cloud Monitoring (/alert)
# ---------------------------------------------------------------------------
import base64

ALERT_PASSWORD = "mot-de-passe-alertes"


def basic(user, password):
    return "Basic " + base64.b64encode(f"{user}:{password}".encode()).decode()


def incident(state="open"):
    return {
        "version": "1.2",
        "incident": {
            "incident_id": "0.abc",
            "state": state,
            "policy_name": "[DEV] API (/health) injoignable",
            "condition_name": "Échec dans plus d'une région",
            "summary": "Le test de disponibilité échoue.",
            "url": "https://console.cloud.google.com/monitoring/alerting/incidents/0.abc",
            "documentation": {"content": "Vérifier : état du service my-api.", "mime_type": "text/markdown"},
        },
    }


@pytest.fixture
def alerting(calls, monkeypatch):
    monkeypatch.setenv("ALERT_WEBHOOK_PASSWORD", ALERT_PASSWORD)
    return calls


def test_alerte_relayee_au_proprietaire(alerting):
    response = client.post("/alert", json=incident(), headers={"Authorization": basic("monitoring", ALERT_PASSWORD)})
    assert response.status_code == 200
    method, payload = alerting["telegram"][-1]
    assert method == "sendMessage"
    assert payload["chat_id"] == OWNER
    assert "🚨 Alerte : [DEV] API (/health) injoignable" in payload["text"]
    assert "Vérifier : état du service my-api." in payload["text"]
    assert "incidents/0.abc" in payload["text"]


def test_alerte_resolue_sans_consigne(alerting):
    client.post("/alert", json=incident("closed"), headers={"Authorization": basic("monitoring", ALERT_PASSWORD)})
    text = alerting["telegram"][-1][1]["text"]
    assert text.startswith("✅ Résolue")
    assert "Vérifier" not in text


@pytest.mark.parametrize(
    "authorization",
    ["", basic("monitoring", "faux"), basic("autre", ALERT_PASSWORD), "Basic !!!", "Bearer x"],
)
def test_alerte_refusee_sans_bon_mot_de_passe(alerting, authorization):
    response = client.post("/alert", json=incident(), headers={"Authorization": authorization})
    assert response.status_code == 401
    assert alerting["telegram"] == []


def test_alerte_refusee_si_mot_de_passe_non_configure(calls, monkeypatch):
    monkeypatch.delenv("ALERT_WEBHOOK_PASSWORD", raising=False)
    response = client.post("/alert", json=incident(), headers={"Authorization": basic("monitoring", "")})
    assert response.status_code == 401


def test_alerte_mal_formee(alerting):
    response = client.post("/alert", json={"x": 1}, headers={"Authorization": basic("monitoring", ALERT_PASSWORD)})
    assert response.status_code == 422
