import Foundation

/// Compte et session (apps/api/src/modules/auth, users, organizations).
extension APIClient {
  /// `POST /v1/auth/login`
  func signIn(email: String, password: String) async throws(APIError) {
    let body = SignInBody(email: email, password: password)
    await session.open(try await sendPublic("POST", "v1/auth/login", body: body).decoded())
  }

  /// `GET /v1/me` et `GET /v1/me/organizations`
  func account() async throws(APIError) -> Account {
    let user: User = try await send("GET", "v1/me").decoded()
    let limit = [URLQueryItem(name: "limit", value: "100")]
    let page: Page<Organization> =
      try await send("GET", "v1/me/organizations", query: limit).decoded()
    return Account(user: user, organizations: page.items)
  }

  /// `POST /v1/auth/logout`. Le téléphone oublie la session même si l'API ne répond pas.
  func signOut() async {
    _ = try? await send("POST", "v1/auth/logout")
    await session.close()
  }

  /// `POST /v1/auth/password-reset/request` : même réponse que le compte existe ou non.
  func requestPasswordReset(email: String) async throws(APIError) {
    _ = try await sendPublic("POST", "v1/auth/password-reset/request", body: ["email": email])
  }

  /// `POST /v1/me/password`
  func changePassword(current: String, new: String) async throws(APIError) {
    let body = ["current_password": current, "new_password": new]
    _ = try await send("POST", "v1/me/password", body: body)
  }
}

private struct SignInBody: Encodable, Sendable {
  struct Device: Encodable, Sendable {
    let name = "iPhone"
    let type = "IOS"
  }

  let email: String
  let password: String
  let device = Device()
}
