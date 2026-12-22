import base64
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
REDIS_CERT_OLD = "-----BEGIN CERTIFICATE-----ancien"


@pytest.fixture
def cloud(calls, monkeypatch):
    """Faux Google Cloud : garde l'état des services, de la base et de Redis, enregistre les appels."""
    def env(host, cert):
        return [{"name": "REDIS_HOST", "value": host}, {"name": "REDIS_PORT", "value": "6378"},
                {"name": "REDIS_CA_CERT", "value": cert},
                {"name": "REDIS_AUTH", "valueSource": {"secretKeyRef": {"secret": "redis-auth", "version": "latest"}}}]

    state = {
        "my-api": {"name": "my-api", "ingress": "INGRESS_TRAFFIC_ALL",
                   "template": {"containers": [{"env": env("10.0.0.3", REDIS_CERT_OLD)}]}},
        "my-web-app": {"name": "my-web-app", "ingress": "INGRESS_TRAFFIC_ALL", "template": {}},
        "my-api-worker": {
            "name": "my-api-worker",
            "ingress": "INGRESS_TRAFFIC_INTERNAL_ONLY",
            "template": {"scaling": {"minInstanceCount": 1, "maxInstanceCount": 1},
                         "containers": [{"env": env("10.0.0.3", REDIS_CERT_OLD)}]},
        },
        "sql": {"state": "RUNNABLE", "settings": {"activationPolicy": "ALWAYS"}},
        "redis": {"state": "READY", "host": "10.0.0.3", "port": 6378,
                  "serverCaCerts": [{"cert": REDIS_CERT_OLD}]},
        "secret_versions": [],
        "calls": [],
        "refuse": set(),
        # Nombre de lectures pendant lesquelles Redis reste « CREATING » / « DELETING »
        "redis_steps": 0,
    }

    def fake_gcp(method, url, payload=None):
        state["calls"].append((method, url, payload))
        path = url.split("?")[0]
        if "sqladmin" in url:
            key = "sql"
        elif "secretmanager" in url:
            key = "secret"
        elif "redis.googleapis.com" in url:
            key = "redis"
        else:
            key = path.rsplit("/", 1)[1]
        if key in state["refuse"]:
            return FakeResponse(403, {"error": {"status": "PERMISSION_DENIED",
                                                "message": "Permission 'run.services.update' denied"}})
        if key == "secret":
            state["secret_versions"].append(base64.b64decode(payload["payload"]["data"]).decode())
            return FakeResponse(200, {"name": "versions/2"})
        if key == "redis":
            redis = state["redis"]
            if path.endswith("/authString"):
                return FakeResponse(200, {"authString": "nouveau-mot-de-passe"})
            if method == "DELETE":
                if redis is None:
                    return FakeResponse(404)
                state["redis"] = {"state": "DELETING"}
                state["redis_steps"] = 1
                return FakeResponse(200, {"name": "operations/2"})
            if method == "POST":
                if state.get("refuse_redis_create"):
                    return FakeResponse(403, {"error": {"status": "PERMISSION_DENIED",
                                                        "message": "Permission 'redis.instances.updateAuth' denied"}})
                if redis is not None:
                    return FakeResponse(409)
                state["created_spec"] = payload
                state["redis"] = {"state": "CREATING"}
                state["redis_steps"] = 2
                return FakeResponse(200, {"name": "operations/3"})
            # GET : l'instance avance d'une étape à chaque lecture
            if redis is None:
                return FakeResponse(404)
            if redis["state"] in ("DELETING", "CREATING"):
                if state["redis_steps"] > 0:
                    state["redis_steps"] -= 1
                elif redis["state"] == "DELETING":
                    state["redis"] = None
                    return FakeResponse(404)
                else:
                    state["redis"] = {"state": "READY", "host": "10.0.0.9", "port": 6378,
                                      "serverCaCerts": [{"cert": "-----BEGIN CERTIFICATE-----neuf"}]}
            return FakeResponse(200, state["redis"])
        if method == "GET":
            return FakeResponse(200, state[key])
        if key == "sql":
            state["sql"]["settings"].update(payload["settings"])
        else:
            assert set(payload) == {url.split("updateMask=")[1]}, "seul le champ modifié est envoyé"
            state[key].update(payload)
        return FakeResponse(200, {"name": "operations/1"})

    monkeypatch.setattr(main, "gcp", fake_gcp)
    monkeypatch.setattr(main, "run_later", lambda task: task())
    monkeypatch.setattr(main, "pause", lambda seconds: None)
    monkeypatch.setenv("GCP_PROJECT_ID", "kitchn-dev")
    monkeypatch.setenv("GCP_REGION", "europe-west9")
    monkeypatch.setenv("SQL_INSTANCE", "monapp-dev-db")
    monkeypatch.setenv("REDIS_INSTANCE", "queues-dev")
    monkeypatch.setenv("REDIS_SECRET", "redis-auth")
    monkeypatch.setenv("REDIS_SPEC", '{"tier": "BASIC", "memorySizeGb": 1}')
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
    assert cloud["redis"] == {"state": "DELETING"}
    # L'accès public est coupé avant le reste, Redis supprimé en dernier
    changes = [(m, url.split("?")[0].rsplit("/", 1)[1]) for m, url, _ in cloud["calls"] if m in ("PATCH", "DELETE")]
    assert changes == [("PATCH", "my-api"), ("PATCH", "my-web-app"), ("PATCH", "my-api-worker"),
                       ("PATCH", "monapp-dev-db"), ("DELETE", "queues-dev")]
    assert sent_texts(calls)[-1].startswith("🌙 Environnement dev éteint.")


def test_start_all_recreates_redis_and_reconnects_api(cloud, calls):
    press("power:off")
    cloud["calls"].clear()
    post(message("/start_all"))
    assert cloud["sql"]["settings"]["activationPolicy"] == "ALWAYS"
    # Redis recréé une fois l'ancien supprimé, avec la configuration de Terraform
    assert cloud["created_spec"] == {"tier": "BASIC", "memorySizeGb": 1}
    assert cloud["redis"]["state"] == "READY"
    # Nouveau mot de passe dans le secret, nouvel hôte et certificat sur l'API et le worker
    assert cloud["secret_versions"] == ["nouveau-mot-de-passe"]
    for name in ("my-api", "my-api-worker"):
        env = {e["name"]: e for e in cloud[name]["template"]["containers"][0]["env"]}
        assert env["REDIS_HOST"]["value"] == "10.0.0.9"
        assert env["REDIS_CA_CERT"]["value"].endswith("neuf")
        assert "valueSource" in env["REDIS_AUTH"]
    assert cloud["my-api-worker"]["template"]["scaling"]["minInstanceCount"] == 1
    assert cloud["my-api"]["ingress"] == "INGRESS_TRAFFIC_ALL"
    assert cloud["my-web-app"]["ingress"] == "INGRESS_TRAFFIC_ALL"
    texts = sent_texts(calls)
    assert "5 à 15 minutes" in texts[-2]
    assert texts[-1].startswith("☀️ Environnement dev rallumé.")
    # Le mot de passe ne sort jamais vers Telegram
    assert not any("nouveau-mot-de-passe" in text for text in texts)
    # Base d'abord, accès public en dernier
    patches = [url.split("?")[0].rsplit("/", 1)[1] for m, url, _ in cloud["calls"] if m == "PATCH"]
    assert patches[0] == "monapp-dev-db"
    assert patches[-2:] == ["my-api", "my-web-app"]


def test_start_all_keeps_services_closed_when_redis_creation_is_refused(cloud, calls):
    press("power:off")
    cloud["refuse_redis_create"] = True
    post(message("/start_all"))
    # La base repart, mais rien n'est ouvert sans Redis (l'API pointerait vers une instance absente)
    assert cloud["sql"]["settings"]["activationPolicy"] == "ALWAYS"
    assert cloud["my-api"]["ingress"] == "INGRESS_TRAFFIC_INTERNAL_ONLY"
    assert cloud["my-web-app"]["ingress"] == "INGRESS_TRAFFIC_INTERNAL_ONLY"
    assert cloud["my-api-worker"]["template"]["scaling"]["minInstanceCount"] == 0
    last = sent_texts(calls)[-1]
    assert last.startswith("⚠️ Rallumage incomplet :")
    assert "redis.instances.updateAuth" in last
    assert "⏸ my-api, my-web-app, my-api-worker : restent fermés tant que Redis n'est pas prêt" in last


def test_start_all_when_redis_still_there_changes_nothing_on_redis(cloud, calls):
    post(message("/start_all"))
    assert cloud["secret_versions"] == []
    assert not any(m in ("POST", "DELETE") for m, url, _ in cloud["calls"] if "redis" in url)
    assert sent_texts(calls)[-1].startswith("☀️ Environnement dev rallumé.")


def test_shutdown_twice_is_harmless(cloud, calls):
    press("power:off")
    cloud["redis"] = None
    press("power:off")
    assert "Redis queues-dev : déjà supprimé" in sent_texts(calls)[-1]


@pytest.mark.parametrize("text", ["/start-all", "/startall", "/start_all@kitchn_bot"])
def test_start_all_variants_are_not_help(cloud, calls, text):
    post(message(text))
    assert any(method == "PATCH" for method, _, _ in cloud["calls"])
    assert "rallumé" in sent_texts(calls)[-1]


def test_status_reports_each_part(cloud, calls):
    post(message("/etat"))
    text = sent_texts(calls)[-1]
    assert "🟢 my-api : accessible" in text
    assert "🟢 my-api-worker : 1 instance(s) minimum" in text
    assert "🟢 base : RUNNABLE" in text
    assert "🟢 Redis : READY" in text
    assert not any(method == "PATCH" for method, _, _ in cloud["calls"])


def test_partial_failure_is_reported(cloud, calls):
    cloud["refuse"].add("my-web-app")
    press("power:off")
    text = sent_texts(calls)[-1]
    assert text.startswith("⚠️ Arrêt incomplet")
    # L'erreur de Google est rapportée telle quelle : elle nomme la permission refusée
    assert "⛔ my-web-app : modification refusée (HTTP 403 PERMISSION_DENIED Permission 'run.services.update' denied)" in text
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


# ---------------------------------------------------------------------------
# Agent SRE : diagnostics, approbations, commandes
# ---------------------------------------------------------------------------
AGENT_SA = "sre-agent-sa@kitchn-aiops-dev.iam.gserviceaccount.com"


@pytest.fixture
def sre(calls, monkeypatch):
    """Faux agent SRE et faux tokeninfo de Google."""
    state = {"agent": [], "tokens": {"bon": {"aud": "telegram-bridge-sre", "email": AGENT_SA, "email_verified": "true"},
                                     "autre-compte": {"aud": "telegram-bridge-sre", "email": "x@y.z", "email_verified": "true"},
                                     "autre-audience": {"aud": "ailleurs", "email": AGENT_SA, "email_verified": "true"}}}

    def fake_get(url, params=None, headers=None, timeout=None):
        claims = state["tokens"].get((params or {}).get("id_token"))
        return FakeResponse(200, claims) if claims else FakeResponse(400)

    state["maintenance"] = False
    state["down"] = False

    def fake_call_agent(path, payload, timeout=130):
        if state["down"]:
            raise main.httpx.ConnectError("injoignable")
        state["agent"].append((path, payload))
        if path == "/approvals":
            return 200, {"status": "executed", "message": "✅ rollback_cloud_run sur my-web-app : exécutée."}
        command = payload["command"]
        if command in ("maintenance_on", "maintenance_off"):
            state["maintenance"] = command == "maintenance_on"
        if command == "maintenance_status":
            return 200, {"message": "état", "maintenance": state["maintenance"]}
        return 200, {"message": f"commande {command}"}

    monkeypatch.setattr(main.httpx, "get", fake_get)
    monkeypatch.setattr(main, "call_agent", fake_call_agent)
    monkeypatch.setattr(main, "run_later", lambda task: task())
    monkeypatch.setenv("SRE_AGENT_URL", "https://sre-agent.example")
    monkeypatch.setenv("SRE_AGENT_AUDIENCE", "sre-agent-approvals-dev")
    monkeypatch.setenv("SRE_AGENT_SERVICE_ACCOUNT", AGENT_SA)
    return state


def notify(body, token="bon"):
    return client.post("/sre/notify", json=body, headers={"Authorization": f"Bearer {token}"})


def test_sre_notify_relays_diagnosis_with_approval_buttons(sre, calls):
    assert notify({"text": "🔎 Agent SRE : diagnostic", "approval_token": "Abc_def-123"}).status_code == 200
    method, payload = calls["telegram"][-1]
    assert payload["chat_id"] == OWNER and payload["text"].startswith("🔎 Agent SRE")
    buttons = payload["reply_markup"]["inline_keyboard"][0]
    assert [b["callback_data"] for b in buttons] == ["sre:ok:Abc_def-123", "sre:no:Abc_def-123"]
    # Sans jeton d'approbation : pas de bouton
    notify({"text": "Pas de diagnostic"})
    assert "reply_markup" not in calls["telegram"][-1][1]


@pytest.mark.parametrize("token", ["autre-compte", "autre-audience", "faux"])
def test_sre_notify_requires_agent_identity(sre, calls, token):
    assert notify({"text": "x"}, token=token).status_code == 401
    assert calls["telegram"] == []


def test_sre_approve_click_is_forwarded_and_buttons_removed(sre, calls):
    post({"callback_query": {"id": "cb", "from": {"id": OWNER}, "data": "sre:ok:Abc_def-123",
                             "message": {"chat": {"id": OWNER}, "message_id": 7}}})
    assert sre["agent"] == [("/approvals", {"token": "Abc_def-123", "approved": True})]
    assert ("editMessageReplyMarkup", {"chat_id": OWNER, "message_id": 7, "reply_markup": {}}) in calls["telegram"]
    assert sent_texts(calls)[-1] == "✅ rollback_cloud_run sur my-web-app : exécutée."


def test_sre_refuse_and_stranger_click(sre, calls):
    press("sre:no:Abc_def-123")
    assert sre["agent"] == [("/approvals", {"token": "Abc_def-123", "approved": False})]
    press("sre:ok:Abc_def-123", user=9999)
    press("sre:ok:pas valide!")
    assert len(sre["agent"]) == 1


def test_sre_commands(sre, calls):
    post(message("/sre_off"))
    post(message("/sre_rearmer"))
    assert [p["command"] for _, p in sre["agent"]] == ["kill_switch_on", "breaker_reset"]
    # Autoriser l'exécution demande une confirmation
    post(message("/sre_on"))
    assert len(sre["agent"]) == 2
    press("sreon:kill_switch_off")
    assert sre["agent"][-1] == ("/control", {"command": "kill_switch_off"})


def test_sre_blocked_approval_gives_buttons_back(sre, calls, monkeypatch):
    monkeypatch.setattr(main, "call_agent", lambda path, payload, timeout=130: (200, {
        "status": "blocked", "message": "⛔ non exécutée, interrupteur général activé"}))
    press("sre:ok:Abc_def-123")
    method, payload = calls["telegram"][-1]
    assert payload["text"].startswith("⛔ non exécutée")
    assert payload["reply_markup"]["inline_keyboard"][0][0]["callback_data"] == "sre:ok:Abc_def-123"


def test_status_survives_one_unreadable_part(cloud, calls, monkeypatch):
    real = main.gcp

    def flaky(method, url, payload=None):
        if "sqladmin" in url:
            raise main.httpx.ReadTimeout("lent")
        return real(method, url, payload)

    monkeypatch.setattr(main, "gcp", flaky)
    post(message("/etat"))
    text = sent_texts(calls)[-1]
    assert "❔ base : illisible (ReadTimeout)" in text
    assert "🟢 my-api : accessible" in text and "🟢 Redis : READY" in text


def agent_commands(sre):
    return [p.get("command") for path, p in sre["agent"] if path == "/control"]


def test_shutdown_puts_agent_in_maintenance_first(cloud, sre, calls, monkeypatch):
    monkeypatch.setenv("ALERT_WEBHOOK_PASSWORD", ALERT_PASSWORD)
    press("power:off")
    assert agent_commands(sre) == ["maintenance_on"]
    assert sre["maintenance"] is True
    assert "Agent SRE en maintenance" in sent_texts(calls)[-1]
    # Pendant la maintenance, les alertes ne sont pas relayées
    response = client.post("/alert", json=incident(), headers={"Authorization": basic("monitoring", ALERT_PASSWORD)})
    assert response.json() == {"ok": True, "relayed": False}


def test_start_all_ends_maintenance_only_when_everything_is_back(cloud, sre, calls):
    press("power:off")
    cloud["refuse"].add("my-web-app")
    post(message("/start_all"))
    assert sre["maintenance"] is True
    assert "maintenu" in sent_texts(calls)[-1]
    cloud["refuse"].clear()
    post(message("/start_all"))
    assert sre["maintenance"] is False
    assert "fin de la maintenance" in sent_texts(calls)[-1]


def test_shutdown_works_even_if_agent_unreachable(cloud, sre, calls):
    sre["down"] = True
    press("power:off")
    assert cloud["sql"]["settings"]["activationPolicy"] == "NEVER"
    text = sent_texts(calls)[-1]
    assert text.startswith("🌙 Environnement dev éteint.")
    assert "mode maintenance non activé" in text


def test_alert_relayed_when_agent_unreachable_or_not_in_maintenance(sre, calls, monkeypatch):
    monkeypatch.setenv("ALERT_WEBHOOK_PASSWORD", ALERT_PASSWORD)
    headers = {"Authorization": basic("monitoring", ALERT_PASSWORD)}
    client.post("/alert", json=incident(), headers=headers)
    assert sent_texts(calls)[-1].startswith("🚨 Alerte")
    sre["maintenance"] = True
    sre["down"] = True
    calls["telegram"].clear()
    client.post("/alert", json=incident(), headers=headers)
    assert sent_texts(calls)[-1].startswith("🚨 Alerte")


def test_validate_reference_asks_confirmation(sre, calls):
    post(message("/valider"))
    assert agent_commands(sre) == []
    payload = [p for m, p in calls["telegram"] if m == "sendMessage"][-1]
    assert payload["reply_markup"]["inline_keyboard"][0][0]["callback_data"] == "sreon:baseline_capture"
    press("sreon:baseline_capture")
    assert agent_commands(sre) == ["baseline_capture"]
    post(message("/sre_fin_maintenance"))
    assert agent_commands(sre)[-1] == "maintenance_off"
    # Une commande non confirmable ne passe jamais par un bouton
    press("sreon:breaker_reset")
    assert agent_commands(sre)[-1] == "maintenance_off"
