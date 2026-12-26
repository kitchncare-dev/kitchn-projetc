import Foundation
import Testing

@testable import KitchnCore

@MainActor
@Suite("Connexion et espace")
struct AppSessionTests {
  private let server = FakeServer()
  private let store = MemoryTokenStore()

  private func session() async throws -> AppSession {
    await server.on("POST v1/auth/login", Sample.tokens("1"))
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    await server.on("GET v1/me", Sample.me())
    await server.on("GET v1/me/organizations", Sample.organizations)
    return AppSession(api: try makeAPI(server, store))
  }

  private func isSignedIn(_ session: AppSession) -> Bool {
    if case .signedIn = session.state { true } else { false }
  }

  @Test("sans session, l'écran de connexion s'affiche sans appeler l'API")
  func firstLaunch() async throws {
    let session = try await session()
    #expect(session.state == .loading)
    await session.start()
    #expect(session.state == .signedOut(notice: nil))
    #expect(await server.calls.isEmpty)
  }

  @Test("connexion : adresse nettoyée, appareil déclaré, mot de passe oublié par le formulaire")
  func signIn() async throws {
    let session = try await session()
    let form = SignInForm(session: session)
    form.email = " camille@example.com \n"
    form.password = "Mot de passe 1!"
    await form.submit()
    #expect(isSignedIn(session))
    #expect(form.password.isEmpty)
    #expect(store.read() == "refresh-1")

    struct Body: Decodable {
      struct Device: Decodable { let type: String }
      let email: String
      let device: Device
    }
    let sent = try #require(await server.requests.first?.httpBody)
    let body = try JSONDecoder().decode(Body.self, from: sent)
    #expect(body.email == "camille@example.com")
    #expect(body.device.type == "IOS")
  }

  @Test("formulaire vide : rien n'est envoyé")
  func emptyForm() async throws {
    let form = SignInForm(session: try await session())
    await form.submit()
    #expect(form.error == "Saisissez votre adresse e-mail et votre mot de passe.")
    #expect(await server.calls.isEmpty)
  }

  @Test(
    "connexion refusée : le message dit pourquoi",
    arguments: [
      (401, "invalid_credentials", "Adresse e-mail ou mot de passe incorrect."),
      (422, "validation_error", "Adresse e-mail ou mot de passe incorrect."),
      (
        403, "account_suspended",
        "Ce compte est suspendu : la connexion n'est pas possible pour le moment."
      ),
      (
        429, "too_many_requests",
        "Trop de tentatives. Patientez quelques minutes, puis réessayez."
      ),
    ])
  func refused(status: Int, code: String, message: String) async throws {
    let session = try await session()
    await server.on("POST v1/auth/login", .refusal(status, code))
    let form = SignInForm(session: session)
    form.email = "camille@example.com"
    form.password = "faux"
    await form.submit()
    #expect(form.error == message)
    #expect(!form.isSending)
    #expect(store.read() == nil)
  }

  @Test("à la réouverture, la session reprend sans mot de passe")
  func relaunch() async throws {
    store.save("refresh-1")
    let session = try await session()
    await session.start()
    #expect(isSignedIn(session))
  }

  @Test("réouverture hors ligne : on peut réessayer, sans perdre la session")
  func relaunchOffline() async throws {
    store.save("refresh-1")
    let session = try await session()
    await server.cutNetwork()
    await session.start()
    #expect(session.state == .failed(message: "Vérifiez votre connexion, puis réessayez."))
    await server.cutNetwork(false)
    await session.start()
    #expect(isSignedIn(session))
  }

  @Test("session expirée : retour à la connexion, avec la raison")
  func expired() async throws {
    store.save("refresh-1")
    let session = try await session()
    await server.on("POST v1/auth/refresh", .refusal(401, "invalid_refresh_token"))
    await session.start()
    #expect(
      session.state == .signedOut(notice: "Votre session a expiré. Connectez-vous de nouveau."))
  }

  @Test("déconnexion : le jeton est effacé, même hors ligne", arguments: [false, true])
  func signOut(offline: Bool) async throws {
    store.save("refresh-1")
    let session = try await session()
    await server.on("POST v1/auth/logout", .init(status: 204))
    await session.start()
    await server.cutNetwork(offline)
    await session.signOut()
    #expect(session.state == .signedOut(notice: nil))
    #expect(store.read() == nil)
  }

  @Test("mot de passe provisoire : il faut en choisir un avant d'entrer")
  func provisional() async throws {
    store.save("refresh-1")
    let session = try await session()
    await server.on("GET v1/me", Sample.me(provisional: true), Sample.me())
    await session.start()
    guard case .choosingPassword = session.state else {
      Issue.record("Choix du mot de passe attendu")
      return
    }

    let form = FirstPasswordForm(session: session)
    form.current = "provisoire"
    form.new = "faible"
    await form.submit()
    #expect(form.error == "Les deux mots de passe ne correspondent pas.")
    form.confirmation = form.new
    let route = "POST v1/me/password"
    await server.on(route, .refusal(422, "validation_error", "Données invalides"))
    await form.submit()
    #expect(form.error?.contains("ne convient pas") == true)

    await server.on(
      route, .refusal(422, "invalid_current_password", "Mot de passe actuel incorrect"))
    await form.submit()
    #expect(form.error == "Mot de passe actuel incorrect")

    await server.on(route, .init(status: 204))
    form.new = "Mot de passe 1!"
    form.confirmation = form.new
    await form.submit()
    #expect(form.error == nil)
    #expect(isSignedIn(session))
  }

  @Test("mot de passe oublié : adresse reprise, puis confirmation")
  func passwordReset() async throws {
    await server.on("POST v1/auth/password-reset/request", .init(status: 202))
    let form = PasswordResetForm(session: try await session(), email: "")
    await form.submit()
    #expect(form.error == "Saisissez l'adresse e-mail de votre compte.")
    form.email = "camille@example.com"
    await form.submit()
    #expect(form.isSent)
  }
}
