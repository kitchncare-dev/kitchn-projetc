import Observation

/// État de l'écran d'accueil : le service répond-il ?
@MainActor
@Observable
public final class ServiceStatus {
  public enum State: Equatable, Sendable {
    case loading
    case available(version: String)
    case failed(message: String)
  }

  public private(set) var state = State.loading
  private let api: APIClient

  public init(api: APIClient) {
    self.api = api
  }

  public func load() async {
    state = .loading
    do {
      state = .available(version: try await api.version().version)
    } catch {
      state = .failed(message: Self.message(for: error))
    }
  }

  private static func message(for error: APIError) -> String {
    switch error {
    case .unreachable: "Vérifiez votre connexion, puis réessayez."
    case .refused(_, _, let message): message
    case .unreadable: "Le service est momentanément indisponible. Réessayez dans quelques minutes."
    }
  }
}
