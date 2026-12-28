import Foundation
import Observation

/// Écran de suivi d'une demande.
@MainActor
@Observable
public final class RequestScreen {
  public enum State: Equatable, Sendable {
    case loading
    /// `warning` : dernière lecture échouée, l'écran n'est peut-être plus à jour
    case loaded(RequestTracking, warning: String?)
    case failed(message: String)
  }

  /// Décision de la personne sur sa demande.
  public enum Decision: Equatable, Sendable {
    case cancel(reason: String)
    case relaunch
    case delete
    case acceptPriceIncrease
    case declinePriceIncrease
    case quote(id: String, QuoteDecision)
    case review(ReviewDraft)
    case renewStartCode
  }

  public private(set) var state = State.loading
  public private(set) var isDeciding = false
  public private(set) var decisionError: String?
  /// La demande n'existe plus : l'écran se ferme
  public private(set) var isDeleted = false
  /// Change quand une décision remet la demande en mouvement : l'écran recommence à la suivre
  public private(set) var restarts = 0

  /// La même tant que la relance n'a pas abouti : une réponse perdue ne relance pas deux fois
  private var relaunchKey = UUID().uuidString
  /// Même rôle, pour deux actions qui n'aboutissent qu'une fois
  private let acceptKey = UUID().uuidString
  private let reviewKey = UUID().uuidString
  private let session: AppSession
  private let requestID: String

  public init(session: AppSession, requestID: String) {
    self.session = session
    self.requestID = requestID
  }

  /// Tant que l'écran est affiché et que la demande peut avancer.
  public func follow(every interval: Duration = .seconds(10)) async {
    await refresh()
    while !Task.isCancelled, isMoving {
      try? await Task.sleep(for: interval)
      if !Task.isCancelled { await refresh() }
    }
  }

  public func refresh() async {
    if case .failed = state { state = .loading }
    var previous: RequestTracking?
    if case .loaded(let tracking, _) = state { previous = tracking }
    do throws(APIError) {
      let tracking = try await session.api.tracking(requestID: requestID, previous: previous)
      state = .loaded(tracking, warning: nil)
    } catch {
      // L'écran a été quitté pendant l'appel : ce n'est pas une panne
      guard !Task.isCancelled else { return }
      switch (error, state) {
      case (.sessionEnded, _): session.end()
      case (_, .loaded(let tracking, _)): state = .loaded(tracking, warning: error.message)
      default: state = .failed(message: error.message)
      }
    }
  }

  /// Rend `true` si la décision est enregistrée.
  @discardableResult
  public func decide(_ decision: Decision) async -> Bool {
    guard !isDeciding else { return false }
    isDeciding = true
    decisionError = nil
    defer { isDeciding = false }
    do throws(APIError) {
      try await send(decision)
    } catch {
      if error == .sessionEnded {
        session.end()
      } else {
        decisionError = error.message
        // La demande a pu changer entre-temps : un technicien a accepté, un collègue l'a annulée
        if case .refused(409, _, _) = error { await refresh() }
      }
      return false
    }
    if decision == .delete {
      isDeleted = true
    } else {
      await refresh()
      if isMoving { restarts += 1 }
    }
    return true
  }

  /// L'écran où l'erreur s'affichait est quitté.
  public func clearError() { decisionError = nil }

  private func send(_ decision: Decision) async throws(APIError) {
    switch decision {
    case .cancel(let reason): try await session.api.cancel(requestID: requestID, reason: reason)
    case .relaunch:
      try await session.api.relaunch(requestID: requestID, key: relaunchKey)
      relaunchKey = UUID().uuidString
    case .delete: try await session.api.delete(requestID: requestID)
    case .acceptPriceIncrease:
      try await session.api.answerPriceIncrease(requestID: requestID, accept: true)
    case .declinePriceIncrease:
      try await session.api.answerPriceIncrease(requestID: requestID, accept: false)
    case .quote(let id, let answer):
      try await session.api.answer(quoteID: id, answer, key: acceptKey)
    case .review(let draft):
      try await session.api.review(requestID: requestID, draft, key: reviewKey)
    case .renewStartCode: try await session.api.renewStartCode(requestID: requestID)
    }
  }

  private var isMoving: Bool {
    if case .loaded(let tracking, _) = state { tracking.request.status.isMoving } else { false }
  }
}
