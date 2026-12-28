import Foundation
import Observation

/// Demandes proposées au technicien, par statut comme sur le site.
@MainActor
@Observable
public final class OfferList {
  public enum View: CaseIterable, Sendable {
    case pending, accepted, declined, expired

    public var label: String {
      switch self {
      case .pending: "En attente"
      case .accepted: "Acceptées"
      case .declined: "Déclinées"
      case .expired: "Expirées"
      }
    }

    var status: OfferStatus {
      switch self {
      case .pending: .pending
      case .accepted: .accepted
      case .declined: .declined
      case .expired: .expired
      }
    }
  }

  public struct Content: Equatable, Sendable {
    public fileprivate(set) var offers: [Offer]
    /// Il reste des propositions plus anciennes à lire
    public fileprivate(set) var hasMore: Bool
    /// Dernière lecture échouée : la liste affichée n'est peut-être plus à jour
    public fileprivate(set) var warning: String?
  }

  public enum State: Equatable, Sendable {
    case loading
    case loaded(Content)
    case failed(message: String)
  }

  public var view = View.pending
  /// Une vue déjà lue se réaffiche tout de suite, puis se met à jour.
  public var state: State { states[view] ?? .loading }

  private static let pageSize = 20
  private static let maximumPageSize = 100

  private let session: AppSession
  private var states: [View: State] = [:]
  private var isLoadingMore = false

  public init(session: AppSession) { self.session = session }

  /// Une nouvelle demande peut arriver à tout moment ; les propositions closes, elles, ne bougent plus.
  public func follow(every interval: Duration = .seconds(30)) async {
    await refresh()
    while !Task.isCancelled, view == .pending {
      try? await Task.sleep(for: interval)
      if !Task.isCancelled { await refresh() }
    }
  }

  /// Relit la vue, avec autant de propositions qu'elle en montre déjà.
  public func refresh() async {
    let view = view
    let shown = content(of: view)?.offers.count ?? 0
    let limit = min(max(shown, Self.pageSize), Self.maximumPageSize)
    if case .failed = state { states[view] = .loading }
    do throws(APIError) {
      let page = try await session.api.offers(view.status, limit: limit, offset: 0)
      states[view] = .loaded(
        Content(offers: page.items, hasMore: page.items.count == limit, warning: nil))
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
      let page = try await session.api.offers(
        view.status, limit: Self.pageSize, offset: shown.offers.count)
      // La liste a pu être relue pendant l'appel, et une proposition changer de page
      guard var content = content(of: view) else { return }
      let known = Set(content.offers.map(\.id))
      content.offers += page.items.filter { !known.contains($0.id) }
      content.hasMore = page.items.count == Self.pageSize
      content.warning = nil
      states[view] = .loaded(content)
    } catch {
      show(error, in: view)
    }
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
