"""Pont Telegram -> GitHub.

Reçoit les messages du bot Telegram (webhook) et les transforme en actions sur les issues GitHub :
- un message texte crée une issue (sans label) et propose un bouton « Lancer l'agent » ;
- le bouton pose le label « ai-dev », ce qui lance le workflow agent-dev ;
- /r <n°> <texte>, ou une réponse à une notification qui contient « #<n°> », ajoute un commentaire ;
- /shutdown, /start_all, /etat : éteint, rallume ou décrit l'environnement dev (voir « Interrupteur ») ;
- POST /alert : relaie au propriétaire les alertes de Google Cloud Monitoring (ADR 0016) ;
- POST /sre/notify : relaie les diagnostics de l'agent SRE, avec « Approuver » / « Refuser » pour une action L2 ;
  le clic, et /sre_on, /sre_off, /sre_rearmer, sont transmis à l'agent (routes /approvals et /control).

Sécurité :
- Telegram signe chaque appel avec un jeton secret (en-tête X-Telegram-Bot-Api-Secret-Token) ;
- seul l'identifiant Telegram du propriétaire est accepté, tout le reste est ignoré ;
- le jeton GitHub n'a que les droits « Issues » sur ce dépôt ;
- l'interrupteur utilise l'identité Cloud Run du bridge (serveur de métadonnées), avec des droits limités aux
  services my-api, my-web-app, my-api-worker, à l'arrêt / démarrage de la base, à la suppression / création de
  l'instance Redis et à l'ajout d'une version du secret redis-auth (infra/modules/telegram-bridge) ;
- /sre/notify exige un jeton d'identité Google du compte de l'agent (vérifié : audience, compte, signature par
  le point tokeninfo de Google) ; vers l'agent, le bridge présente un jeton d'identité de son propre compte ;
- /alert exige une authentification Basic (utilisateur « monitoring », mot de passe ALERT_WEBHOOK_PASSWORD
  généré par Terraform) ; sans mot de passe configuré, la route refuse tout ;
- les secrets viennent de Secret Manager (variables d'environnement Cloud Run), jamais du code.
"""

import base64
import hmac
import json
import logging
import os
import re
import threading
import time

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
    "• /shutdown : tout éteindre (accès public coupé, worker arrêté, base arrêtée, Redis supprimé), après confirmation\n"
    "• /start_all : tout rallumer (la base met 2 à 5 minutes, Redis 5 à 15)\n"
    "• /etat : allumé ou éteint\n\n"
    "Agent SRE (diagnostics et actions, dev) :\n"
    "• /sre_on : autoriser l'exécution des actions que tu approuves (interrupteur désactivé)\n"
    "• /sre_off : arrêt d'urgence, plus aucune action exécutée\n"
    "• /sre_rearmer : réarmer le disjoncteur après des échecs\n"
    "• /valider : enregistrer la configuration actuelle de l'API et du front comme référence (restauration)\n"
    "• /sre_fin_maintenance : lever le mode maintenance si /start_all n'a pas pu le faire\n\n"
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
# - la base Cloud SQL est arrêtée (activation NEVER : seul le stockage reste facturé) ;
# - Redis (Memorystore) est SUPPRIMÉ (il ne peut pas être arrêté). Les files sont recréées au démarrage ; ce qui
#   y restait est perdu, sauf ce que l'API a gardé dans sa sauvegarde en base (ADR 0024). Réservé au dev.
# Rallumage : base et Redis d'abord ; Redis neuf a un autre hôte, mot de passe et certificat : le bridge ajoute
# une version au secret redis-auth et met à jour REDIS_HOST / REDIS_PORT / REDIS_CA_CERT de my-api et du worker,
# puis rallume le worker et rouvre l'accès. La création de Redis prend 5 à 15 minutes : elle se termine en
# arrière-plan et le bridge prévient à la fin. Chaque étape est idempotente : relancer /start_all reprend.
# Terraform ignore l'accès public, les instances minimum et l'activation de la base ; il relit Redis (nouvel hôte,
# mot de passe, certificat) au prochain apply. deploy.yml refuse de déployer un environnement éteint.
#
# Les modifications de service n'envoient que le champ changé (updateMask) : renvoyer le service entier
# demandait des droits sur des champs que l'interrupteur ne touche pas.
# ---------------------------------------------------------------------------
INGRESS_OPEN = "INGRESS_TRAFFIC_ALL"
INGRESS_CLOSED = "INGRESS_TRAFFIC_INTERNAL_ONLY"
REDIS_ENV = ("REDIS_HOST", "REDIS_PORT", "REDIS_CA_CERT")
REDIS_WAIT_SECONDS = 25 * 60
REDIS_POLL_SECONDS = 20


def run_later(task) -> None:
    """Tâche longue après la réponse à Telegram (remplacée par un appel direct dans les tests)."""
    threading.Thread(target=task, daemon=True).start()


def pause(seconds: float) -> None:
    time.sleep(seconds)


def google_error(response: httpx.Response) -> str:
    """Résumé lisible d'une erreur Google (code, statut, message : il nomme la permission refusée)."""
    try:
        error = (response.json() or {}).get("error") or {}
    except ValueError:
        error = {}
    detail = " ".join(str(part) for part in (error.get("status"), error.get("message")) if part)
    return f"HTTP {response.status_code}" + (f" {detail[:300]}" if detail else "")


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


def redis_instances_url() -> str:
    return (
        f"https://redis.googleapis.com/v1/projects/{setting('GCP_PROJECT_ID')}"
        f"/locations/{setting('GCP_REGION')}/instances"
    )


def redis_url() -> str:
    return f"{redis_instances_url()}/{setting('REDIS_INSTANCE')}"


def public_services() -> list[str]:
    return [setting("API_SERVICE") or "my-api", setting("WEB_SERVICE") or "my-web-app"]


def worker_service() -> str:
    return setting("WORKER_SERVICE") or "my-api-worker"


def redis_services() -> list[str]:
    """Services qui se connectent à Redis (variables REDIS_* à mettre à jour après recréation)."""
    return [public_services()[0], worker_service()]


def patch_service(name: str, mask: str, body: dict) -> str:
    response = gcp("PATCH", f"{run_service_url(name)}?updateMask={mask}", body)
    if response.status_code != 200:
        return f"⛔ {name} : modification refusée ({google_error(response)})"
    return f"✅ {name}"


def set_ingress(name: str, value: str) -> str:
    return patch_service(name, "ingress", {"ingress": value})


def update_template(name: str, change) -> str:
    """Lit le modèle de révision, applique « change » et ne renvoie que lui (nouvelle révision)."""
    current = gcp("GET", run_service_url(name))
    if current.status_code != 200:
        return f"⛔ {name} : lecture impossible ({google_error(current)})"
    template = current.json().get("template") or {}
    change(template)
    return patch_service(name, "template", {"template": template})


def set_min_instances(name: str, count: int) -> str:
    def change(template: dict) -> None:
        template.setdefault("scaling", {})["minInstanceCount"] = count

    return update_template(name, change)


def set_database(policy: str) -> str:
    instance = setting("SQL_INSTANCE")
    response = gcp("PATCH", sql_instance_url(), {"settings": {"activationPolicy": policy}})
    if response.status_code != 200:
        return f"⛔ base {instance} : refusé ({google_error(response)})"
    return f"✅ base {instance}"


def power_configured() -> bool:
    return all(setting(name) for name in ("GCP_PROJECT_ID", "GCP_REGION", "SQL_INSTANCE"))


def redis_managed() -> bool:
    return all(setting(name) for name in ("REDIS_INSTANCE", "REDIS_SPEC", "REDIS_SECRET"))


NOT_CONFIGURED = "⛔ Interrupteur non configuré (GCP_PROJECT_ID, GCP_REGION, SQL_INSTANCE : Terraform du bridge)."


# --- Redis -------------------------------------------------------------------
def delete_redis() -> str:
    name = setting("REDIS_INSTANCE")
    response = gcp("DELETE", redis_url())
    if response.status_code == 404:
        return f"✅ Redis {name} : déjà supprimé"
    if response.status_code != 200:
        return f"⛔ Redis {name} : suppression refusée ({google_error(response)})"
    return f"✅ Redis {name} : suppression lancée"


def redis_state() -> tuple[str, dict]:
    """(« ABSENT », « READY », « CREATING », « DELETING »… ou « ERREUR … », instance)."""
    response = gcp("GET", redis_url())
    if response.status_code == 404:
        return "ABSENT", {}
    if response.status_code != 200:
        return f"ERREUR {google_error(response)}", {}
    instance = response.json()
    return str(instance.get("state", "?")), instance


def create_redis() -> str | None:
    """Lance la création ; renvoie un message d'erreur, ou None si elle est lancée (ou déjà en cours)."""
    spec = json.loads(setting("REDIS_SPEC"))
    response = gcp("POST", f"{redis_instances_url()}?instanceId={setting('REDIS_INSTANCE')}", spec)
    if response.status_code in (200, 409):
        return None
    return f"⛔ Redis : création refusée ({google_error(response)})"


def wait_redis_ready() -> tuple[str | None, dict]:
    """Attend Redis prêt, en le recréant dès que l'ancienne instance a fini d'être supprimée."""
    deadline = time.monotonic() + REDIS_WAIT_SECONDS
    while True:
        state, instance = redis_state()
        if state == "READY":
            return None, instance
        if state.startswith("ERREUR"):
            return f"⛔ Redis : {state}", {}
        if state == "ABSENT":
            error = create_redis()
            if error:
                return error, {}
        if time.monotonic() >= deadline:
            return f"⛔ Redis toujours « {state} » après {REDIS_WAIT_SECONDS // 60} minutes : relance /start_all", {}
        pause(REDIS_POLL_SECONDS)


def service_env(service: dict) -> dict[str, str]:
    containers = (service.get("template") or {}).get("containers") or [{}]
    return {e.get("name"): e.get("value") for e in containers[0].get("env") or [] if "value" in e}


def reconnect_redis(instance: dict) -> list[str]:
    """Si Redis a changé (recréé), nouveau mot de passe dans redis-auth puis REDIS_* de l'API et du worker."""
    wanted = {
        "REDIS_HOST": str(instance.get("host", "")),
        "REDIS_PORT": str(instance.get("port", 6379)),
        "REDIS_CA_CERT": str(((instance.get("serverCaCerts") or [{}])[0]).get("cert", "")),
    }
    current = gcp("GET", run_service_url(public_services()[0]))
    if current.status_code != 200:
        return [f"⛔ {public_services()[0]} : lecture impossible ({google_error(current)})"]
    if all(service_env(current.json()).get(k) == v for k, v in wanted.items()):
        return []

    # Le mot de passe ne passe que du serveur Redis au secret : jamais journalisé ni envoyé sur Telegram
    auth = gcp("GET", f"{redis_url()}/authString")
    if auth.status_code != 200:
        return [f"⛔ Redis : lecture du mot de passe refusée ({google_error(auth)})"]
    secret = (
        f"https://secretmanager.googleapis.com/v1/projects/{setting('GCP_PROJECT_ID')}"
        f"/secrets/{setting('REDIS_SECRET')}:addVersion"
    )
    data = base64.b64encode(str(auth.json().get("authString", "")).encode()).decode()
    added = gcp("POST", secret, {"payload": {"data": data}})
    if added.status_code != 200:
        return [f"⛔ secret {setting('REDIS_SECRET')} : ajout refusé ({google_error(added)})"]

    def change(template: dict) -> None:
        for container in template.get("containers") or []:
            for entry in container.get("env") or []:
                if entry.get("name") in wanted:
                    entry["value"] = wanted[entry["name"]]
                    entry.pop("valueSource", None)

    lines = [f"✅ secret {setting('REDIS_SECRET')} : nouveau mot de passe"]
    lines += [update_template(name, change).replace("✅ " + name, f"✅ {name} : raccordé au nouveau Redis")
              for name in redis_services()]
    return lines


# --- Commandes -----------------------------------------------------------------
def report(chat_id: int, ok_title: str, ko_title: str, lines: list[str], footer: str) -> None:
    ok = all(line.startswith("✅") for line in lines)
    send(chat_id, f"{ok_title if ok else ko_title}\n" + "\n".join(lines) + (f"\n\n{footer}" if footer else ""))


def shutdown(chat_id: int) -> None:
    if not power_configured():
        send(chat_id, NOT_CONFIGURED)
        return
    # Agent SRE en maintenance d'abord : les alertes provoquées par l'arrêt ne sont ni diagnostiquées ni relayées
    note = agent_maintenance(True)
    # Puis fermer l'accès public, et arrêter ce qui tourne derrière
    lines = [set_ingress(name, INGRESS_CLOSED) for name in public_services()]
    lines.append(set_min_instances(worker_service(), 0))
    lines.append(set_database("NEVER"))
    if redis_managed():
        lines.append(delete_redis())
    footer = "/start_all pour tout rallumer." if redis_managed() else "Redis reste allumé (privé). /start_all pour tout rallumer."
    if note:
        footer = f"{note}\n{footer}"
    report(chat_id, "🌙 Environnement dev éteint.", "⚠️ Arrêt incomplet (relance /shutdown) :", lines, footer)


def finish_start(chat_id: int, lines: list[str]) -> None:
    """Redis prêt (et raccordé), puis worker, puis accès public."""
    if redis_managed():
        error, instance = wait_redis_ready()
        if error:
            waiting = f"⏸ {', '.join([*public_services(), worker_service()])} : restent fermés tant que Redis n'est pas prêt"
            report(chat_id, "", "⚠️ Rallumage incomplet :", lines + [error, waiting],
                   "Relance /start_all : il reprend où il s'est arrêté.")
            return
        lines = lines + ["✅ Redis prêt"] + reconnect_redis(instance)
    lines.append(set_min_instances(worker_service(), 1))
    lines += [set_ingress(name, INGRESS_OPEN) for name in public_services()]
    footer = "La base met 2 à 5 minutes à redémarrer : /etat pour suivre."
    # Fin de la maintenance seulement si tout est rallumé (sinon les alertes restent muettes)
    if all(line.startswith("✅") for line in lines):
        note = agent_maintenance(False)
    else:
        note = "🔧 Agent SRE : mode maintenance maintenu tant que le rallumage est incomplet." if sre_configured() else None
    if note:
        footer = f"{footer}\n{note}"
    report(
        chat_id,
        "☀️ Environnement dev rallumé.",
        "⚠️ Rallumage incomplet (relance /start_all) :",
        lines,
        footer,
    )


def start_all(chat_id: int) -> None:
    if not power_configured():
        send(chat_id, NOT_CONFIGURED)
        return
    # D'abord ce qui est long à démarrer : la base, puis Redis
    lines = [set_database("ALWAYS")]
    if not redis_managed() or redis_state()[0] == "READY":
        finish_start(chat_id, lines)
        return
    send(
        chat_id,
        "☀️ Rallumage en cours.\n" + "\n".join(lines)
        + "\n⏳ Redis est en cours de (re)création : 5 à 15 minutes. Je te préviens quand tout est rouvert.",
    )

    def task() -> None:
        try:
            finish_start(chat_id, lines)
        except Exception:  # noqa: BLE001 - on prévient toujours le propriétaire
            log.exception("Erreur pendant le rallumage")
            send(chat_id, "⛔ Erreur pendant le rallumage (voir les journaux du bridge). Relance /start_all.")

    run_later(task)


def status_line(label: str, check) -> str:
    """Une ligne de /etat ; une partie illisible (délai, erreur réseau) n'empêche pas les autres."""
    try:
        return check()
    except Exception as error:  # on rapporte, on ne plante pas
        log.exception("/etat : %s illisible", label)
        return f"❔ {label} : illisible ({type(error).__name__}), réessaie /etat"


def public_status(name: str) -> str:
    response = gcp("GET", run_service_url(name))
    if response.status_code != 200:
        return f"❔ {name} : {google_error(response)}"
    open_ = response.json().get("ingress", INGRESS_OPEN) == INGRESS_OPEN
    return f"{'🟢' if open_ else '🔴'} {name} : {'accessible' if open_ else 'fermé'}"


def worker_status() -> str:
    response = gcp("GET", run_service_url(worker_service()))
    if response.status_code != 200:
        return f"❔ {worker_service()} : {google_error(response)}"
    count = ((response.json().get("template") or {}).get("scaling") or {}).get("minInstanceCount", 0)
    return f"{'🟢' if count else '🔴'} {worker_service()} : {count} instance(s) minimum"


def database_status() -> str:
    response = gcp("GET", sql_instance_url())
    if response.status_code != 200:
        return f"❔ base : {google_error(response)}"
    instance = response.json()
    policy = (instance.get("settings") or {}).get("activationPolicy", "?")
    running = policy == "ALWAYS" and instance.get("state") == "RUNNABLE"
    return f"{'🟢' if running else '🔴'} base : {instance.get('state', '?')} (activation {policy})"


def redis_status() -> str:
    state, _ = redis_state()
    icon = "🟢" if state == "READY" else ("❔" if state.startswith("ERREUR") else "🔴")
    return f"{icon} Redis : {'supprimé' if state == 'ABSENT' else state}"


def status(chat_id: int) -> None:
    if not power_configured():
        send(chat_id, NOT_CONFIGURED)
        return
    lines = [status_line(name, lambda n=name: public_status(n)) for name in public_services()]
    lines.append(status_line(worker_service(), worker_status))
    lines.append(status_line("base", database_status))
    if redis_managed():
        lines.append(status_line("Redis", redis_status))
    send(chat_id, "État de l'environnement dev :\n" + "\n".join(lines))


def confirm_shutdown(chat_id: int) -> None:
    redis = " et Redis supprimé (files vidées)" if redis_managed() else ""
    send(
        chat_id,
        f"Éteindre l'environnement dev ? L'application ne sera plus accessible, la base sera arrêtée{redis}.",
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
    if command in SRE_COMMANDS:
        sre_command(chat_id, command)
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
    elif action == "sre":
        decision, _, token = value.partition(":")
        if decision in ("ok", "no") and SRE_TOKEN.match(token):
            sre_answer(chat_id, callback["message"].get("message_id"), token, decision == "ok")
    elif action == "sreon" and value in SRE_CONFIRMED:
        send_control(chat_id, value)
    elif action == "sreon" and value == "cancel":
        send(chat_id, "Annulé : rien n'a changé.")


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
    # Mode maintenance (/shutdown) : alertes attendues, non relayées. Agent injoignable : on relaie.
    if agent_in_maintenance():
        log.info("Alerte non relayée (maintenance) : %s", incident.get("policy_name"))
        return {"ok": True, "relayed": False}
    send(owner, format_alert(incident))
    return {"ok": True}


# ---------------------------------------------------------------------------
# Agent SRE (projet AIOps) : diagnostics, approbations L2, interrupteur (ADR 0022, lot 5)
# - l'agent POSTe /sre/notify {text, approval_token} avec un jeton d'identité Google de son compte ;
# - un clic « Approuver » / « Refuser » est transmis à l'agent (POST /approvals) en arrière-plan : l'exécution du
#   workflow prend jusqu'à ~100 s ; la réponse de l'agent (exécutée, refusée, bloquée…) est renvoyée ici ;
# - le bridge ne décide rien : l'agent revérifie tout au clic (usage unique, échéance, interrupteur, disjoncteur).
# ---------------------------------------------------------------------------
SRE_TOKEN = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
SRE_COMMANDS = {
    "/sre_on": ("kill_switch_off", "Autoriser l'exécution des actions approuvées ?"),
    "/sre_off": ("kill_switch_on", None),
    "/sre_rearmer": ("breaker_reset", None),
    "/valider": ("baseline_capture", "Enregistrer la configuration actuelle de l'API et du front comme référence ?"),
    "/sre_fin_maintenance": ("maintenance_off", None),
}
# Commandes qui passent par un bouton de confirmation (sreon:<commande>)
SRE_CONFIRMED = {action for action, confirmation in SRE_COMMANDS.values() if confirmation}
CONFIRMATION_NOTES = {
    "kill_switch_off": " Chaque action restera soumise à ton approbation.",
    "baseline_capture": " L'agent pourra proposer d'y revenir si la configuration s'en écarte (avec ton approbation).",
}


def sre_buttons(token: str) -> list[list[dict]]:
    return [[
        {"text": "✅ Approuver", "callback_data": f"sre:ok:{token}"},
        {"text": "🚫 Refuser", "callback_data": f"sre:no:{token}"},
    ]]


def sre_configured() -> bool:
    return all(setting(name) for name in ("SRE_AGENT_URL", "SRE_AGENT_AUDIENCE", "SRE_AGENT_SERVICE_ACCOUNT"))


def identity_token(audience: str) -> str:
    """Jeton d'identité Google du compte du bridge (serveur de métadonnées), pour appeler l'agent."""
    response = httpx.get(
        "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity",
        params={"audience": audience, "format": "full"},
        headers={"Metadata-Flavor": "Google"},
        timeout=5,
    )
    response.raise_for_status()
    return response.text


def call_agent(path: str, payload: dict, timeout: float = 130) -> tuple[int, dict]:
    response = httpx.post(
        f"{setting('SRE_AGENT_URL').rstrip('/')}{path}",
        json=payload,
        headers={"Authorization": f"Bearer {identity_token(setting('SRE_AGENT_AUDIENCE'))}"},
        timeout=timeout,
    )
    try:
        body = response.json() if response.content else {}
    except ValueError:
        body = {}
    if response.status_code != 200:
        log.error("Agent SRE %s : HTTP %s", path, response.status_code)
    return response.status_code, body if isinstance(body, dict) else {}


def verify_agent_token(authorization: str) -> bool:
    """Jeton d'identité Google : signature et expiration vérifiées par Google (tokeninfo), puis audience et compte."""
    expected = setting("SRE_AGENT_SERVICE_ACCOUNT")
    if not expected or not authorization.startswith("Bearer "):
        return False
    response = httpx.get("https://oauth2.googleapis.com/tokeninfo", params={"id_token": authorization[7:]}, timeout=5)
    if response.status_code != 200:
        return False
    claims = response.json()
    audience = setting("SRE_NOTIFY_AUDIENCE") or "telegram-bridge-sre"
    return (
        hmac.compare_digest(str(claims.get("aud", "")), audience)
        and hmac.compare_digest(str(claims.get("email", "")), expected)
        and str(claims.get("email_verified", "")).lower() == "true"
    )


def sre_answer(chat_id: int, message_id: int | None, token: str, approved: bool) -> None:
    if not sre_configured():
        send(chat_id, "⛔ Agent SRE non configuré (SRE_AGENT_URL : Terraform du bridge).")
        return
    # Les boutons disparaissent : un seul clic par action (l'agent le garantit aussi)
    if message_id is not None:
        telegram("editMessageReplyMarkup", {"chat_id": chat_id, "message_id": message_id, "reply_markup": {}})
    send(chat_id, "⏳ Approbation transmise à l'agent : exécution en cours (jusqu'à 2 minutes)." if approved
         else "Refus transmis à l'agent.")

    def task() -> None:
        try:
            code, body = call_agent("/approvals", {"token": token, "approved": approved})
            # Bloquée (interrupteur, disjoncteur) : l'action reste en attente, on remet les boutons
            buttons = sre_buttons(token) if body.get("status") == "blocked" else None
            send(chat_id, body.get("message") or f"⛔ L'agent a répondu HTTP {code}.", buttons)
        except Exception:
            log.exception("Erreur pendant l'approbation")
            send(chat_id, "⛔ Agent injoignable : l'action n'a pas été confirmée (voir les journaux du bridge).")

    run_later(task)


def sre_command(chat_id: int, command: str) -> None:
    if not sre_configured():
        send(chat_id, "⛔ Agent SRE non configuré (SRE_AGENT_URL : Terraform du bridge).")
        return
    action, confirmation = SRE_COMMANDS[command]
    if confirmation:
        send(chat_id, confirmation + CONFIRMATION_NOTES.get(action, ""), [[
            {"text": "Oui", "callback_data": f"sreon:{action}"},
            {"text": "Annuler", "callback_data": "sreon:cancel"},
        ]])
        return
    send_control(chat_id, action)


def send_control(chat_id: int, action: str) -> None:
    try:
        code, body = call_agent("/control", {"command": action})
        send(chat_id, body.get("message") or f"⛔ L'agent a répondu HTTP {code}.")
    except Exception:
        log.exception("Erreur pendant la commande SRE")
        send(chat_id, "⛔ Agent injoignable (voir les journaux du bridge).")


def agent_maintenance(active: bool) -> str | None:
    """Pose ou lève le mode maintenance de l'agent. Jamais bloquant ; None si l'agent n'est pas configuré."""
    if not sre_configured():
        return None
    try:
        code, _ = call_agent("/control", {"command": "maintenance_on" if active else "maintenance_off"}, timeout=20)
    except Exception:
        log.exception("Mode maintenance de l'agent SRE")
        code = 0
    if code == 200:
        return ("🔧 Agent SRE en maintenance : alertes ni diagnostiquées ni relayées." if active
                else "🔧 Agent SRE : fin de la maintenance, diagnostics repris.")
    return ("⚠️ Agent SRE injoignable : mode maintenance non activé, des alertes peuvent arriver." if active
            else "⚠️ Agent SRE injoignable : mode maintenance non levé (/sre_fin_maintenance).")


def agent_in_maintenance() -> bool:
    """Vrai seulement si l'agent répond que la maintenance est active (injoignable : faux, on relaie)."""
    if not sre_configured():
        return False
    try:
        code, body = call_agent("/control", {"command": "maintenance_status"}, timeout=10)
    except Exception:
        log.exception("Lecture du mode maintenance de l'agent SRE")
        return False
    return code == 200 and body.get("maintenance") is True


@app.post("/sre/notify")
async def sre_notify(request: Request, authorization: str = Header(default="")) -> dict:
    if not verify_agent_token(authorization):
        raise HTTPException(status_code=401)
    body = await request.json()
    text = body.get("text") if isinstance(body, dict) else None
    if not isinstance(text, str) or not text.strip():
        raise HTTPException(status_code=422)
    token = body.get("approval_token")
    owner = owner_id()
    if owner is None:
        return {"ok": True}
    buttons = sre_buttons(token) if isinstance(token, str) and SRE_TOKEN.match(token) else None
    send(owner, text, buttons)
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
