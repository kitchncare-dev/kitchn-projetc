import KitchnCore
import SwiftUI

/// Demandes proposées au technicien, avec son état en ligne en tête.
struct OfferListView: View {
  /// La liste se relit seulement quand elle est visible, et repart quand la vue change.
  private struct Following: Equatable {
    let view: OfferList.View
    let isActive: Bool
  }

  private let session: AppSession
  private let presence: Presence
  /// Équipe que la personne gère
  private let teamID: String?
  private let onAccepted: @MainActor (_ missionID: String?) -> Void
  @State private var list: OfferList
  @Environment(\.scenePhase) private var scenePhase

  init(
    session: AppSession, presence: Presence, teamID: String?,
    onAccepted: @escaping @MainActor (_ missionID: String?) -> Void
  ) {
    self.session = session
    self.presence = presence
    self.teamID = teamID
    self.onAccepted = onAccepted
    _list = State(initialValue: OfferList(session: session))
  }

  var body: some View {
    Screen {
      if let status = presence.status {
        OnlineToggle(presence: presence, status: status)
      }
      if let teamID {
        Section {
          NavigationLink {
            TeamDispatchView(session: session, organizationID: teamID)
          } label: {
            Label("Répartir dans l'équipe", systemImage: "person.2")
              .font(.emphasis)
          }
          .buttonStyle(.open)
        }
      }
      Tabs(
        "Afficher les propositions", selection: $list.view,
        options: Array(OfferList.View.allCases)
      ) { $0.label }
      offers
    }
    .background(Color(.paper))
    .navigationTitle("Propositions")
    .navigationDestination(for: String.self) { id in
      OfferView(session: session, presence: presence, offerID: id, onAccepted: onAccepted)
    }
    .refreshable { await list.refresh() }
    .task(id: Following(view: list.view, isActive: scenePhase == .active)) {
      if scenePhase == .active { await list.follow() }
    }
  }

  /// Vide ou en échec, la liste le dit sous l'état en ligne, qui reste accessible.
  @ViewBuilder private var offers: some View {
    switch list.state {
    case .loading:
      LoadingView()
    case .loaded(let content) where content.offers.isEmpty:
      EmptyState(
        list.view == .pending ? "Aucune proposition en attente" : "Rien à afficher",
        icon: "tray",
        message: list.view == .pending
          ? "Les demandes proches de vous et correspondant à vos compétences apparaîtront ici."
          : "Les propositions de cette catégorie apparaîtront ici.")
    case .loaded(let content):
      if let warning = content.warning { WarningRow(message: warning) }
      ForEach(content.offers) { offer in
        Section {
          NavigationLink(value: offer.id) { OfferRow(offer: offer) }
            .buttonStyle(.open)
        }
      }
      if content.hasMore {
        ProgressView()
          .accessibilityLabel("Chargement de la suite")
          .frame(maxWidth: .infinity)
          .bare()
          .task(id: content.offers.count) { await list.loadMore() }
      }
    case .failed(let message):
      LoadFailure(message: message) { await list.refresh() }
    }
  }
}

/// L'interrupteur montre l'état enregistré par l'API, jamais une supposition.
private struct OnlineToggle: View {
  let presence: Presence
  let status: OnlineStatus

  var body: some View {
    Toggle(
      isOn: Binding {
        status.isOnline
      } set: { online in
        Task { await presence.set(online: online) }
      }
    ) {
      VStack(alignment: .leading, spacing: 2) {
        Text(status.title)
          .font(.emphasis)
        Text(status.detail)
          .font(.meta)
          .foregroundStyle(Color(.inkMuted))
      }
    }
    .toggleStyle(BrandToggleStyle(isLeading: true))
    .disabled(presence.isChanging)
    .bare()
    if let error = presence.error { FormError(message: error) }
  }
}

private struct OfferRow: View {
  let offer: Offer

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      CardHeading(name: offer.equipment.name)
      Pill(offer.urgency.label, tone: offer.urgency.isUrgent ? .danger : .neutral)
      VStack(alignment: .leading, spacing: 2) {
        Text("Vous percevez \(offer.fee)")
          .font(.emphasis)
          .foregroundStyle(Color(.ink))
        Text(offer.location)
        if offer.isFeeIncreased { Text("Frais de déplacement augmentés") }
        Text(offer.dateLabel)
      }
      .font(.meta)
      .foregroundStyle(Color(.inkMuted))
    }
    .accessibilityElement(children: .combine)
  }
}
