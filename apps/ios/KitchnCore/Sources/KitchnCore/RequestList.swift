import Foundation
import Observation

/// Demandes d'une organisation, en trois vues comme sur le site.
@MainActor
@Observable
public final class RequestList {
  public enum View: CaseIterable, Sendable {
    case active, closed, drafts

    public var label: String {
      switch self {
      case .active: "En cours"
      case .closed: "Clôturées"
      case .drafts: "Brouillons"
      }
    }

    var filter: URLQueryItem {
      switch self {
      case .active: URLQueryItem(name: "phase", value: "ACTIVE")
      case .closed: URLQueryItem(name: "phase", value: "CLOSED")
      case .drafts: URLQueryItem(name: "status", value: "DRAFT")
      }
    }
  }

  public struct Content: Equatable, Sendable {
    public fileprivate(set) var requests: [ServiceRequest]
    /// Il reste des demandes plus anciennes à lire
    public fileprivate(set) var hasMore: Bool
    /// Dernière lecture échouée : la liste affichée n'est peut-être plus à jour
    public fileprivate(set) var warning: String?

    public var hasSeveralEstablishments: Bool {
      Set(requests.map(\.establishment.id)).count > 1
    }
  }

  public enum State: Equatable, Sendable {
    case loading
    case loaded(Content)
    case failed(message: String)
  }

  public var view = View.active
  /// Une vue déjà lue se réaffiche tout de suite, puis se met à jour.
  public var state: State { states[view] ?? .loading }

  private static let pageSize = 20
  private static let maximumPageSize = 100

  private let session: AppSession
  private let organizationID: String
  private var states: [View: State] = [:]
  private var isLoadingMore = false

  public init(session: AppSession, organizationID: String) {
    self.session = session
    self.organizationID = organizationID
  }

  /// Tant que la liste est à l'écran : une recherche de technicien aboutit sans que la personne agisse.
  public func follow(every interval: Duration = .seconds(10)) async {
    await refresh()
    while !Task.isCancelled, isSearching {
      try? await Task.sleep(for: interval)
      if !Task.isCancelled { await refresh() }
    }
  }

  /// Relit la vue, avec autant de demandes qu'elle en montre déjà.
  public func refresh() async {
    let view = view
    let shown = content(of: view)?.requests.count ?? 0
    let limit = min(max(shown, Self.pageSize), Self.maximumPageSize)
    if case .failed = state { states[view] = .loading }
    do throws(APIError) {
      let page = try await session.api.serviceRequests(
        organizationID: organizationID, view: view, limit: limit, offset: 0)
      states[view] = .loaded(
        Content(requests: page.items, hasMore: page.items.count == limit, warning: nil))
    } catch {
      show(error, in: view)
    }
  }

  /// La suite de la liste, quand la personne arrive au bout.
  public func loadMore() async {
    let view = view
    guard !isLoadingMore, let shown = content(of: view), shown.hasMore else { return }
    isLoadingMore = true
    defer { isLoadingMore = false }
    do throws(APIError) {
      let page = try await session.api.serviceRequests(
        organizationID: organizationID, view: view, limit: Self.pageSize,
        offset: shown.requests.count)
      // La liste a pu être relue pendant l'appel, et une demande changer de page
      guard var content = content(of: view) else { return }
      let known = Set(content.requests.map(\.id))
      content.requests += page.items.filter { !known.contains($0.id) }
      content.hasMore = page.items.count == Self.pageSize
      content.warning = nil
      states[view] = .loaded(content)
    } catch {
      show(error, in: view)
    }
  }

  private var isSearching: Bool {
    content(of: view)?.requests.contains { $0.status == .submitted } ?? false
  }

  private func content(of view: View) -> Content? {
    if case .loaded(let content) = states[view] { content } else { nil }
  }

  private func show(_ error: APIError, in view: View) {
    // L'écran a été quitté pendant l'appel : ce n'est pas une panne
    guard !Task.isCancelled else { return }
    if error == .sessionEnded { return session.end() }
    if var content = content(of: view) {
      content.warning = error.message
      states[view] = .loaded(content)
    } else {
      states[view] = .failed(message: error.message)
    }
  }
}
