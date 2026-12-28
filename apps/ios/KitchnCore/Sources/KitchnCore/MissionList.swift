import Foundation
import Observation

/// Missions en cours du technicien.
@MainActor
@Observable
public final class MissionList {
  public enum State: Equatable, Sendable {
    case loading
    /// `warning` : dernière lecture échouée, la liste n'est peut-être plus à jour
    case loaded([Mission], warning: String?)
    case failed(message: String)
  }

  public private(set) var state = State.loading
  private let session: AppSession

  public init(session: AppSession) { self.session = session }

  public func follow(every interval: Duration = .seconds(30)) async {
    while !Task.isCancelled {
      await refresh()
      try? await Task.sleep(for: interval)
    }
  }

  public func refresh() async {
    if case .failed = state { state = .loading }
    do throws(APIError) {
      state = .loaded(try await session.api.missions(), warning: nil)
    } catch {
      // L'écran a été quitté pendant l'appel : ce n'est pas une panne
      guard !Task.isCancelled else { return }
      switch (error, state) {
      case (.sessionEnded, _): session.end()
      case (_, .loaded(let missions, _)): state = .loaded(missions, warning: error.message)
      default: state = .failed(message: error.message)
      }
    }
  }
}
