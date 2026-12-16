"""Pont Telegram -> GitHub.

Reçoit les messages du bot Telegram (webhook) et les transforme en actions sur les issues GitHub :
- un message texte crée une issue (sans label) et propose un bouton « Lancer l'agent » ;
- le bouton pose le label « ai-dev », ce qui lance le workflow agent-dev ;
- /r <n°> <texte>, ou une réponse à une notification qui contient « #<n°> », ajoute un commentaire ;
- /shutdown, /start_all, /etat : éteint, rallume ou décrit l'environnement dev (voir « Interrupteur ») ;
- POST /alert : relaie au propriétaire les alertes de Google Cloud Monitoring (ADR 0016).

Sécurité :
- Telegram signe chaque appel avec un jeton secret (en-tête X-Telegram-Bot-Api-Secret-Token) ;
- seul l'identifiant Telegram du propriétaire est accepté, tout le reste est ignoré ;
- le jeton GitHub n'a que les droits « Issues » sur ce dépôt ;
- l'interrupteur utilise l'identité Cloud Run du bridge (serveur de métadonnées), avec des droits limités aux
  services my-api, my-web-app, my-api-worker et à l'arrêt / démarrage de la base (infra/modules/telegram-bridge) ;
- /alert exige une authentification Basic (utilisateur « monitoring », mot de passe ALERT_WEBHOOK_PASSWORD
  généré par Terraform) ; sans mot de passe configuré, la route refuse tout ;
- les secrets viennent de Secret Manager (variables d'environnement Cloud Run), jamais du code.
"""

import base64
import hmac
import logging
import os
import re

import httpx
from fastapi import FastAPI, Header, HTTPException, Request

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("telegram-bridge")

AGENT_LABEL = "ai-dev"
MAX_TITLE_LENGTH = 120
HELP_TEXT = (
    "Envoie-moi une tâche en un message :\n"
    "• 1re ligne : le titre de l'issue\n"
    "• lignes suivantes : objectif, comportement attendu, critères d'acceptation\n\n"
    "Je crée l'issue, puis tu cliques sur « 🚀 Lancer l'agent ».\n\n"
    "Autres commandes :\n"
    "• /r <n°> <texte> : répondre dans l'issue n° (par exemple aux questions de l'orchestrateur)\n"
    "• répondre à une de mes notifications : ajoute ton texte en commentaire de l'issue concernée\n\n"
    "Environnement dev :\n"
    "• /shutdown : tout éteindre (accès public coupé, worker arrêté, base arrêtée), après confirmation\n"
    "• /start_all : tout rallumer (la base met 2 à 5 minutes)\n"
    "• /etat : allumé ou éteint\n\n"
    "• /aide : ce message"
)

app = FastAPI(title="telegram-bridge", version="1.0.0")


# ---------------------------------------------------------------------------
# Configuration (lue à chaque appel pour simplifier les tests)
# ---------------------------------------------------------------------------
def setting(name: str) -> str:
    return os.environ.get(name, "").strip()


def owner_id() -> int | None:
    """Identifiant Telegram du propriétaire ; None (mode mise en service) s'il vaut 0 ou est absent."""
    value = setting("TELEGRAM_OWNER_ID")
    return int(value) if value.isdigit() and int(value) > 0 else None


# ---------------------------------------------------------------------------
# Appels sortants (remplacés par des faux dans les tests)
# ---------------------------------------------------------------------------
def telegram(method: str, payload: dict) -> dict:
    token = setting("TELEGRAM_BOT_TOKEN")
    response = httpx.post(f"https://api.telegram.org/bot{token}/{method}", json=payload, timeout=10)
    if response.status_code != 200:
        log.error("Telegram %s : HTTP %s", method, response.status_code)
    return response.json() if response.content else {}


def github(method: str, path: str, payload: dict | None = None) -> httpx.Response:
    repo = setting("GITHUB_REPO")
    response = httpx.request(
        method,
        f"https://api.github.com/repos/{repo}{path}",
        json=payload,
        headers={
            "Authorization": f"Bearer {setting('GITHUB_TOKEN')}",
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
        },
        timeout=15,
    )
    if response.status_code >= 400 and response.status_code != 404:
        log.error("GitHub %s %s : HTTP %s", method, path, response.status_code)
    return response


def metadata_token() -> str:
    """Jeton d'accès Google du compte de service du bridge (serveur de métadonnées de Cloud Run)."""
    response = httpx.get(
        "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
        headers={"Metadata-Flavor": "Google"},
        timeout=5,
    )
    response.raise_for_status()
    return response.json()["access_token"]


def gcp(method: str, url: str, payload: dict | None = None) -> httpx.Response:
    """Appel d'une API Google Cloud (Cloud Run, Cloud SQL Admin) avec l'identité du bridge."""
    response = httpx.request(
        method, url, json=payload, headers={"Authorization": f"Bearer {metadata_token()}"}, timeout=15
    )
    if response.status_code >= 400:
        log.error("Google Cloud %s %s : HTTP %s", method, url.split("?")[0], response.status_code)
    return response


def send(chat_id: int, text: str, buttons: list[list[dict]] | None = None) -> None:
    payload: dict = {"chat_id": chat_id, "text": text[:4000], "disable_web_page_preview": True}
    if buttons:
        payload["reply_markup"] = {"inline_keyboard": buttons}
    telegram("sendMessage", payload)


# ---------------------------------------------------------------------------
# Actions sur GitHub
# ---------------------------------------------------------------------------
def build_issue(text: str) -> tuple[str, str]:
    """Première ligne = titre, le reste = description."""
    lines = text.strip().splitlines()
    title = lines[0].strip()[:MAX_TITLE_LENGTH] or "Tâche envoyée depuis Telegram"
    details = "\n".join(lines[1:]).strip() or "_Aucun détail fourni : l'orchestrateur posera ses questions._"
    body = (
        "## Description\n\n"
        f"{details}\n\n"
        "---\n"
        "_Issue créée depuis Telegram. Les rubriques manquantes (objectif, comportement attendu, "
        "critères d'acceptation) peuvent être complétées sur GitHub avant le lancement._"
    )
    return title, body


def create_issue(chat_id: int, text: str) -> None:
    title, body = build_issue(text)
    response = github("POST", "/issues", {"title": title, "body": body})
    if response.status_code != 201:
        send(chat_id, f"⛔ Impossible de créer l'issue (GitHub a répondu {response.status_code}).")
        return
    issue = response.json()
    number, url = issue["number"], issue["html_url"]
    send(
        chat_id,
        f"📝 Issue #{number} créée : {title}\n\nVérifie-la ou complète-la, puis lance l'agent.",
        [[
            {"text": "🚀 Lancer l'agent", "callback_data": f"launch:{number}"},
            {"text": "Voir sur GitHub", "url": url},
        ]],
    )


def launch_agent(chat_id: int, number: int) -> None:
    # Retirer puis remettre le label : GitHub n'envoie l'événement « labeled » qu'à l'ajout
    github("DELETE", f"/issues/{number}/labels/{AGENT_LABEL}")
    response = github("POST", f"/issues/{number}/labels", {"labels": [AGENT_LABEL]})
    if response.status_code != 200:
        send(chat_id, f"⛔ Impossible de lancer l'agent sur #{number} (GitHub a répondu {response.status_code}).")
        return
    send(chat_id, f"🚀 Agent lancé sur #{number}. Je te préviens à la fin.")


def comment_issue(chat_id: int, number: int, text: str) -> None:
    response = github("POST", f"/issues/{number}/comments", {"body": f"{text}\n\n_(envoyé depuis Telegram)_"})
    if response.status_code != 201:
        send(chat_id, f"⛔ Impossible de commenter #{number} (GitHub a répondu {response.status_code}).")
        return
    send(
        chat_id,
        f"💬 Commentaire ajouté sur #{number}.",
        [[{"text": "🔁 Relancer l'agent", "callback_data": f"launch:{number}"}]],
    )


# ---------------------------------------------------------------------------
# Interrupteur de l'environnement dev (/shutdown, /start_all, /etat)
# Éteint :
# - my-api et my-web-app n'acceptent plus que le trafic interne : Internet reçoit une erreur, aucune
#   instance ne démarre (sans requête, Cloud Run descend à 0) ;
# - my-api-worker passe à 0 instance minimum (il n'a déjà que le trafic interne) ;
# - la base Cloud SQL est arrêtée (activation NEVER : seul le stockage reste facturé).
# Redis (Memorystore) ne s'arrête pas (seulement supprimable) : il reste allumé, sur le réseau privé.
# Terraform ignore ces réglages (lifecycle) et deploy.yml refuse de déployer un environnement éteint.
# ---------------------------------------------------------------------------
INGRESS_OPEN = "INGRESS_TRAFFIC_ALL"
INGRESS_CLOSED = "INGRESS_TRAFFIC_INTERNAL_ONLY"


def run_service_url(name: str) -> str:
    return (
        f"https://run.googleapis.com/v2/projects/{setting('GCP_PROJECT_ID')}"
        f"/locations/{setting('GCP_REGION')}/services/{name}"
    )


def sql_instance_url() -> str:
    return (
        f"https://sqladmin.googleapis.com/v1/projects/{setting('GCP_PROJECT_ID')}"
        f"/instances/{setting('SQL_INSTANCE')}"
    )


def public_services() -> list[str]:
    return [setting("API_SERVICE") or "my-api", setting("WEB_SERVICE") or "my-web-app"]


def worker_service() -> str:
    return setting("WORKER_SERVICE") or "my-api-worker"


def update_service(name: str, change) -> str:
    """Lit le service, applique « change » et le réécrit (comme gcloud). Renvoie une ligne de compte rendu."""
    url = run_service_url(name)
    current = gcp("GET", url)
    if current.status_code != 200:
        return f"⛔ {name} : lecture impossible (HTTP {current.status_code})"
    service = current.json()
    change(service)
    response = gcp("PATCH", url, service)
    if response.status_code != 200:
        return f"⛔ {name} : modification refusée (HTTP {response.status_code})"
    return f"✅ {name}"


def set_ingress(value: str):
    def change(service: dict) -> None:
        service["ingress"] = value

    return change


def set_min_instances(count: int):
    def change(service: dict) -> None:
        service.setdefault("template", {}).setdefault("scaling", {})["minInstanceCount"] = count

    return change


def set_database(policy: str) -> str:
    instance = setting("SQL_INSTANCE")
    response = gcp("PATCH", sql_instance_url(), {"settings": {"activationPolicy": policy}})
    if response.status_code != 200:
        return f"⛔ base {instance} : refusé (HTTP {response.status_code})"
    return f"✅ base {instance}"


def power_configured() -> bool:
    return all(setting(name) for name in ("GCP_PROJECT_ID", "GCP_REGION", "SQL_INSTANCE"))


NOT_CONFIGURED = "⛔ Interrupteur non configuré (GCP_PROJECT_ID, GCP_REGION, SQL_INSTANCE : Terraform du bridge)."


def shutdown(chat_id: int) -> None:
    if not power_configured():
        send(chat_id, NOT_CONFIGURED)
        return
    # D'abord fermer l'accès public, puis arrêter ce qui tourne derrière
    lines = [update_service(name, set_ingress(INGRESS_CLOSED)) for name in public_services()]
    lines.append(update_service(worker_service(), set_min_instances(0)))
    lines.append(set_database("NEVER"))
    ok = all(line.startswith("✅") for line in lines)
    title = "🌙 Environnement dev éteint." if ok else "⚠️ Arrêt incomplet :"
    send(
        chat_id,
        f"{title}\n" + "\n".join(lines) + "\n\nRedis reste allumé (privé). /start_all pour tout rallumer.",
    )


def start_all(chat_id: int) -> None:
    if not power_configured():
        send(chat_id, NOT_CONFIGURED)
        return
    # D'abord la base (la plus longue à démarrer) et le worker, puis l'accès public
    lines = [set_database("ALWAYS"), update_service(worker_service(), set_min_instances(1))]
    lines += [update_service(name, set_ingress(INGRESS_OPEN)) for name in public_services()]
    ok = all(line.startswith("✅") for line in lines)
    title = "☀️ Environnement dev en cours de rallumage." if ok else "⚠️ Rallumage incomplet :"
    send(
        chat_id,
        f"{title}\n" + "\n".join(lines) + "\n\nLa base met 2 à 5 minutes à redémarrer : /etat pour suivre.",
    )


def status(chat_id: int) -> None:
    if not power_configured():
        send(chat_id, NOT_CONFIGURED)
        return
    lines = []
    for name in public_services():
        response = gcp("GET", run_service_url(name))
        if response.status_code != 200:
            lines.append(f"❔ {name} : HTTP {response.status_code}")
            continue
        open_ = response.json().get("ingress", INGRESS_OPEN) == INGRESS_OPEN
        lines.append(f"{'🟢' if open_ else '🔴'} {name} : {'accessible' if open_ else 'fermé'}")
    response = gcp("GET", run_service_url(worker_service()))
    if response.status_code == 200:
        count = ((response.json().get("template") or {}).get("scaling") or {}).get("minInstanceCount", 0)
        lines.append(f"{'🟢' if count else '🔴'} {worker_service()} : {count} instance(s) minimum")
    else:
        lines.append(f"❔ {worker_service()} : HTTP {response.status_code}")
    response = gcp("GET", sql_instance_url())
    if response.status_code == 200:
        instance = response.json()
        policy = (instance.get("settings") or {}).get("activationPolicy", "?")
        running = policy == "ALWAYS" and instance.get("state") == "RUNNABLE"
        lines.append(
            f"{'🟢' if running else '🔴'} base : {instance.get('state', '?')} (activation {policy})"
        )
    else:
        lines.append(f"❔ base : HTTP {response.status_code}")
    send(chat_id, "État de l'environnement dev :\n" + "\n".join(lines))


def confirm_shutdown(chat_id: int) -> None:
    send(
        chat_id,
        "Éteindre l'environnement dev ? L'application ne sera plus accessible et la base sera arrêtée.",
        [[
            {"text": "🌙 Oui, tout éteindre", "callback_data": "power:off"},
            {"text": "Annuler", "callback_data": "power:cancel"},
        ]],
    )


POWER_COMMANDS = {
    "/shutdown": confirm_shutdown,
    "/start_all": start_all,
    "/startall": start_all,
    "/start-all": start_all,  # Telegram ne reconnaît pas le tiret comme commande, mais le texte arrive tel quel
    "/etat": status,
    "/status": status,
}


# ---------------------------------------------------------------------------
# Traitement des messages Telegram
# ---------------------------------------------------------------------------
ISSUE_REF = re.compile(r"#(\d+)")
REPLY_COMMAND = re.compile(r"^/r(?:epondre)?(?:@\w+)?\s+#?(\d+)\s+(.+)$", re.DOTALL)


def handle_message(message: dict) -> None:
    chat_id = message["chat"]["id"]
    text = (message.get("text") or "").strip()
    if not text:
        send(chat_id, "Je ne comprends que les messages texte.")
        return

    # Avant /start : « /start_all » commence aussi par « /start »
    command = text.split()[0].split("@")[0].lower()
    if command in POWER_COMMANDS:
        POWER_COMMANDS[command](chat_id)
        return

    if text.startswith(("/start", "/aide", "/help")):
        send(chat_id, HELP_TEXT)
        return

    match = REPLY_COMMAND.match(text)
    if match:
        comment_issue(chat_id, int(match.group(1)), match.group(2).strip())
        return

    if text.startswith("/"):
        send(chat_id, "Commande inconnue.\n\n" + HELP_TEXT)
        return

    # Réponse à une de mes notifications : on retrouve le numéro d'issue dans le message d'origine
    replied = (message.get("reply_to_message") or {}).get("text") or ""
    ref = ISSUE_REF.search(replied)
    if ref:
        comment_issue(chat_id, int(ref.group(1)), text)
        return

    create_issue(chat_id, text)


def handle_callback(callback: dict) -> None:
    telegram("answerCallbackQuery", {"callback_query_id": callback["id"]})
    chat_id = callback["message"]["chat"]["id"]
    action, _, value = (callback.get("data") or "").partition(":")
    if action == "launch" and value.isdigit():
        launch_agent(chat_id, int(value))
    elif action == "power" and value == "off":
        shutdown(chat_id)
    elif action == "power" and value == "cancel":
        send(chat_id, "Arrêt annulé : rien n'a changé.")


def sender_id(update: dict) -> int | None:
    for key in ("message", "callback_query"):
        if key in update:
            return (update[key].get("from") or {}).get("id")
    return None


@app.get("/health")
def health() -> dict:
    return {"status": "OK"}


# ---------------------------------------------------------------------------
# Alertes Cloud Monitoring (canal « webhook_basicauth », charge utile version 1.2)
# ---------------------------------------------------------------------------
ALERT_USER = "monitoring"
MAX_DOC_LENGTH = 1500


def alert_authorized(authorization: str) -> bool:
    expected = setting("ALERT_WEBHOOK_PASSWORD")
    if not expected or not authorization.startswith("Basic "):
        return False
    try:
        user, _, password = base64.b64decode(authorization[6:]).decode().partition(":")
    except ValueError:
        return False
    return hmac.compare_digest(user, ALERT_USER) and hmac.compare_digest(password, expected)


def format_alert(incident: dict) -> str:
    """Texte Telegram d'un incident : état, règle, résumé, consigne (documentation de la règle), lien."""
    resolved = incident.get("state") == "closed"
    lines = [
        f"{'✅ Résolue' if resolved else '🚨 Alerte'} : {incident.get('policy_name') or 'règle inconnue'}",
    ]
    if incident.get("summary"):
        lines.append(str(incident["summary"]))
    if incident.get("condition_name"):
        lines.append(f"Condition : {incident['condition_name']}")
    documentation = (incident.get("documentation") or {}).get("content") or ""
    if documentation and not resolved:
        lines += ["", documentation.strip()[:MAX_DOC_LENGTH]]
    if incident.get("url"):
        lines += ["", f"Détail : {incident['url']}"]
    return "\n".join(lines)


@app.post("/alert")
async def alert(request: Request, authorization: str = Header(default="")) -> dict:
    if not alert_authorized(authorization):
        raise HTTPException(status_code=401, headers={"WWW-Authenticate": "Basic"})
    body = await request.json()
    incident = body.get("incident") if isinstance(body, dict) else None
    if not isinstance(incident, dict):
        raise HTTPException(status_code=422)
    owner = owner_id()
    if owner is None:
        log.warning("Alerte reçue mais propriétaire non configuré : %s", incident.get("policy_name"))
        return {"ok": True}
    send(owner, format_alert(incident))
    return {"ok": True}


@app.post("/webhook")
async def webhook(
    request: Request,
    x_telegram_bot_api_secret_token: str = Header(default=""),
) -> dict:
    expected = setting("TELEGRAM_WEBHOOK_SECRET")
    if not expected or not hmac.compare_digest(x_telegram_bot_api_secret_token, expected):
        raise HTTPException(status_code=403)

    update = await request.json()
    user = sender_id(update)
    owner = owner_id()

    # Mise en service : tant que le propriétaire n'est pas configuré, on donne seulement son identifiant
    if owner is None:
        if "message" in update:
            send(update["message"]["chat"]["id"], f"Ton identifiant Telegram est : {user}\n"
                 "Enregistre-le dans le secret « telegram-owner-id », puis redéploie le bridge.")
        return {"ok": True}

    if user != owner:
        log.warning("Message ignoré : expéditeur non autorisé")
        return {"ok": True}

    try:
        if "message" in update:
            handle_message(update["message"])
        elif "callback_query" in update:
            handle_callback(update["callback_query"])
    except Exception:  # on répond toujours 200 à Telegram, sinon il renvoie le message en boucle
        log.exception("Erreur pendant le traitement")
        chat = (update.get("message") or (update.get("callback_query") or {}).get("message") or {}).get("chat", {})
        if chat.get("id"):
            send(chat["id"], "⛔ Erreur interne du bridge (voir les journaux Cloud Run).")
    return {"ok": True}
