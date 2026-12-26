import Foundation

/// Jetons de la personne connectée (ADR 0004) : jeton d'accès en mémoire, jeton de renouvellement dans le trousseau.
///
/// Un jeton de renouvellement ne sert qu'une fois : présenté deux fois, l'API y voit un vol et ferme la session. Des
/// appels simultanés attendent donc le même renouvellement.
actor Session {
  typealias Renew = @Sendable (_ refreshToken: String) async -> Result<Tokens, APIError>

  private let store: any RefreshTokenStore
  private let renew: Renew
  private var access: (token: String, expiresAt: Date)?
  private var renewal: Task<Result<String, APIError>, Never>?
  /// Change à chaque connexion ou déconnexion : un renouvellement parti avant n'écrase pas la suite.
  private var generation = 0

  init(store: any RefreshTokenStore, renew: @escaping Renew) {
    self.store = store
    self.renew = renew
  }

  var isOpen: Bool { store.read() != nil }

  func open(_ tokens: Tokens) {
    generation += 1
    renewal = nil
    keep(tokens)
  }

  func close() {
    generation += 1
    renewal = nil
    access = nil
    store.delete()
  }

  /// Jeton d'accès valable, renouvelé s'il expire dans moins de 30 secondes ou si l'API vient de refuser `rejected`.
  func accessToken(replacing rejected: String? = nil) async throws(APIError) -> String {
    if let access, access.token != rejected, access.expiresAt > Date.now.addingTimeInterval(30) {
      return access.token
    }
    let current = renewal ?? startRenewal()
    return try await current.value.get()
  }

  private func startRenewal() -> Task<Result<String, APIError>, Never> {
    let started = generation
    let task = Task { await self.renewed(for: started) }
    renewal = task
    return task
  }

  private func renewed(for started: Int) async -> Result<String, APIError> {
    guard started == generation, let refreshToken = store.read() else {
      return .failure(.sessionEnded)
    }
    let result = await renew(refreshToken)
    guard started == generation else { return .failure(.sessionEnded) }
    renewal = nil
    switch result {
    case .success(let tokens):
      keep(tokens)
      return .success(tokens.accessToken)
    // Jeton expiré ou révoqué, compte suspendu : session finie. Une coupure, elle, laisse la session ouverte.
    case .failure(.refused(let status, _, _)) where status == 401 || status == 403:
      close()
      return .failure(.sessionEnded)
    case .failure(let error):
      return .failure(error)
    }
  }

  private func keep(_ tokens: Tokens) {
    store.save(tokens.refreshToken)
    access = (tokens.accessToken, Date.now.addingTimeInterval(TimeInterval(tokens.expiresIn)))
  }
}
