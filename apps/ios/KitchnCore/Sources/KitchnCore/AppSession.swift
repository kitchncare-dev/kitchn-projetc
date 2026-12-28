import Foundation
import Observation

/// Ce que montre l'application : connexion, choix du mot de passe, ou espace de la personne.
@MainActor
@Observable
public final class AppSession {
  public enum State: Equatable, Sendable {
    case loading
    /// `notice` : pourquoi la personne n'est plus connectée, si elle l'était
    case signedOut(notice: String?)
    case choosingPassword(Account)
    case signedIn(Account)
    case failed(message: String)
  }

  public private(set) var state = State.loading
  public let outbox: MessageOutbox
  let drafts: DraftStore
  let api: APIClient

  /// `storage` : dossier des messages non envoyés et des saisies en cours ; sans lui, gardés en mémoire seulement.
  public init(api: APIClient, storage: URL? = nil) {
    self.api = api
    outbox = MessageOutbox(api: api, storage: storage?.appending(path: "Messages"))
    drafts = DraftStore(root: storage?.appending(path: "Drafts"))
    outbox.onSessionEnded = { [weak self] in self?.end() }
  }

  /// À l'ouverture de l'application, et pour réessayer.
  public func start() async {
    state = .loading
    guard await api.session.isOpen else {
      state = .signedOut(notice: nil)
      return
    }
    await loadAccount()
  }

  public func signOut() async {
    state = .loading
    outbox.clear()
    drafts.clear()
    await api.signOut()
    state = .signedOut(notice: nil)
  }

  func signIn(email: String, password: String) async throws(APIError) {
    try await api.signIn(email: email, password: password)
    await loadAccount()
  }

  func choosePassword(current: String, new: String) async throws(APIError) {
    try await api.changePassword(current: current, new: new)
    await loadAccount()
  }

  /// À appeler quand un écran reçoit `sessionEnded`.
  func end() {
    state = .signedOut(notice: APIError.sessionEnded.message)
  }

  private func loadAccount() async {
    do throws(APIError) {
      let account = try await api.account()
      outbox.open(userID: account.user.id)
      drafts.open(userID: account.user.id)
      state = account.user.mustChoosePassword ? .choosingPassword(account) : .signedIn(account)
    } catch .sessionEnded {
      end()
    } catch {
      state = .failed(message: error.message)
    }
  }
}
