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

  public private(set) var state = State.loading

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
    do throws(APIError) {
      state = .loaded(try await session.api.tracking(requestID: requestID), warning: nil)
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

  private var isMoving: Bool {
    if case .loaded(let tracking, _) = state { tracking.request.status.isMoving } else { false }
  }
}
