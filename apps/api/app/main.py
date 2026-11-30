
from fastapi import FastAPI
from fastapi.responses import JSONResponse

VERSION = "1.0.0"

app = FastAPI(
    title="API Test",
    description="API de test déployée sur Google Cloud Run",
    version=VERSION
)


@app.get("/")
def root():
    return {"status": "OK"}


@app.get("/health")
def health():
    return {"status": "OK"}


@app.get("/version")
def version():
    return {"version": VERSION}


# Route toujours interdite : renvoie 403 au format d'erreur de l'API
@app.get("/bot", responses={403: {"description": "Accès interdit"}})
def bot():
    return JSONResponse(
        status_code=403,
        content={
            "detail": "vous n'êtes pas autorisé a accéder a cette ressource",
            "code": "forbidden",
        },
    )

