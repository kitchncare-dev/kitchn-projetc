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
    List {
      if let status = presence.status {
        Section { OnlineToggle(presence: presence, status: status) }
      }
      if let teamID {
        Section {
          NavigationLink {
            TeamDispatchView(session: session, organizationID: teamID)
          } label: {
            Label("Répartir dans l'équipe", systemImage: "person.2")
          }
          .frame(minHeight: 44)
        }
      }
      Section {
        Picker("Afficher les propositions", selection: $list.view) {
          ForEach(OfferList.View.allCases, id: \.self) { Text($0.label) }
        }
        .pickerStyle(.segmented)
        .listRowInsets(EdgeInsets())
        .listRowBackground(Color.clear)
      }
      offers
    }
    .listSectionSpacing(12)
    .scrollContentBackground(.hidden)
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
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
        .frame(maxWidth: .infinity)
        .padding(.top, 48)
        .listRowBackground(Color.clear)
    case .loaded(let content) where content.offers.isEmpty:
      ContentUnavailableView(
        list.view == .pending ? "Aucune proposition en attente" : "Rien à afficher",
        systemImage: "tray",
        description: Text(
          list.view == .pending
            ? "Les demandes proches de vous et correspondant à vos compétences apparaîtront ici."
            : "Les propositions de cette catégorie apparaîtront ici.")
      )
      .listRowBackground(Color.clear)
    case .loaded(let content):
      if let warning = content.warning { WarningRow(message: warning) }
      ForEach(content.offers) { offer in
        Section {
          NavigationLink(value: offer.id) { OfferRow(offer: offer) }
        }
      }
      if content.hasMore {
        ProgressView()
          .accessibilityLabel("Chargement de la suite")
          .frame(maxWidth: .infinity)
          .listRowBackground(Color.clear)
          .task(id: content.offers.count) { await list.loadMore() }
      }
    case .failed(let message):
      LoadFailure(message: message) { await list.refresh() }
        .listRowBackground(Color.clear)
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
          .fontWeight(.medium)
        Text(status.detail)
          .font(.subheadline)
          .foregroundStyle(Color(.inkMuted))
      }
    }
    .tint(Color.accentColor)
    .disabled(presence.isChanging)
    if let error = presence.error { FormError(message: error) }
  }
}

private struct OfferRow: View {
  let offer: Offer

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(offer.equipment.name)
        .font(.headline)
      Pill(offer.urgency.label, tone: offer.urgency.isUrgent ? .danger : .neutral)
      VStack(alignment: .leading, spacing: 2) {
        Text("Vous percevez \(offer.fee)")
          .fontWeight(.medium)
          .foregroundStyle(Color(.ink))
        Text(offer.location)
        if offer.isFeeIncreased { Text("Frais de déplacement augmentés") }
        Text(offer.dateLabel)
      }
      .font(.subheadline)
      .foregroundStyle(Color(.inkMuted))
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)
  }
}
