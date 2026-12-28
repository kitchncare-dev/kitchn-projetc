import Foundation
import Observation

/// Une proposition et la réponse du technicien. Tout se confirme en ligne : le client est prévenu, un prix est engagé.
@MainActor
@Observable
public final class OfferScreen {
  public enum State: Equatable, Sendable {
    case loading
    /// `warning` : dernière lecture échouée, l'écran n'est peut-être plus à jour
    case loaded(Offer, warning: String?)
    case failed(message: String)
  }

  public enum Outcome: Equatable, Sendable {
    case accepted(missionID: String?)
    case declined
  }

  public private(set) var state = State.loading
  public private(set) var isResponding = false
  public private(set) var error: String?
  public private(set) var outcome: Outcome?

  /// La même à chaque essai : une réponse perdue n'engage pas deux fois
  private let acceptKey = UUID().uuidString
  private let session: AppSession
  private let presence: Presence
  private let offerID: String

  public init(session: AppSession, presence: Presence, offerID: String) {
    self.session = session
    self.presence = presence
    self.offerID = offerID
  }

  /// Tant que la proposition attend une réponse : un autre technicien peut la prendre.
  public func follow(every interval: Duration = .seconds(30)) async {
    await refresh()
    while !Task.isCancelled, case .loaded(let offer, _) = state, offer.canAccept {
      try? await Task.sleep(for: interval)
      if !Task.isCancelled, !isResponding { await refresh() }
    }
  }

  public func refresh() async {
    if case .failed = state { state = .loading }
    do throws(APIError) {
      state = .loaded(try await session.api.offer(id: offerID), warning: nil)
    } catch {
      guard !Task.isCancelled else { return }
      switch (error, state) {
      case (.sessionEnded, _): session.end()
      case (_, .loaded(let offer, _)): state = .loaded(offer, warning: error.message)
      default: state = .failed(message: error.message)
      }
    }
  }

  /// Hors ligne, le technicien passe d'abord en ligne : l'API refuse sinon l'acceptation.
  public func accept() async {
    await respond { () throws(APIError) in
      if self.presence.status?.isOnline == false, await !self.presence.set(online: true) {
        self.error = self.presence.error
        return nil
      }
      let offer = try await self.session.api.accept(offerID: self.offerID, key: self.acceptKey)
      return .accepted(missionID: offer.assignmentID)
    }
  }

  public func decline() async {
    await respond { () throws(APIError) in
      try await self.session.api.decline(offerID: self.offerID)
      return .declined
    }
  }

  private func respond(
    _ answer: @MainActor () async throws(APIError) -> Outcome?
  ) async {
    guard !isResponding, outcome == nil else { return }
    isResponding = true
    error = nil
    defer { isResponding = false }
    do throws(APIError) {
      outcome = try await answer()
    } catch {
      switch error {
      case .sessionEnded: session.end()
      case .refused(409, "offer_not_available", _):
        self.error = "Trop tard : cette demande n'est plus disponible."
        await refresh()
      case .refused(409, _, _):
        self.error = error.message
        await refresh()
      default: self.error = error.message
      }
    }
  }
}
