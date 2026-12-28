import KitchnCore
import SwiftUI

/// Une proposition : ce qu'il faut savoir pour répondre, puis la réponse.
struct OfferView: View {
  private let presence: Presence
  private let onAccepted: @MainActor (_ missionID: String?) -> Void
  @State private var screen: OfferScreen
  @State private var isDeclining = false
  @Environment(\.dismiss) private var dismiss
  @Environment(\.scenePhase) private var scenePhase

  init(
    session: AppSession, presence: Presence, offerID: String,
    onAccepted: @escaping @MainActor (_ missionID: String?) -> Void
  ) {
    self.presence = presence
    self.onAccepted = onAccepted
    _screen = State(
      initialValue: OfferScreen(session: session, presence: presence, offerID: offerID))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Proposition")
      .navigationBarTitleDisplayMode(.inline)
      .task(id: scenePhase == .active) {
        if scenePhase == .active { await screen.follow() }
      }
      .onChange(of: screen.outcome) { _, outcome in
        guard let outcome else { return }
        dismiss()
        if case .accepted(let missionID) = outcome { onAccepted(missionID) }
      }
  }

  @ViewBuilder private var content: some View {
    switch screen.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .loaded(let offer, let warning):
      List {
        if let warning { WarningRow(message: warning) }
        summary(offer)
        response(offer)
        Section("Panne décrite par le client") { Text(offer.description) }
        EquipmentSection(equipment: offer.equipment)
      }
      .scrollContentBackground(.hidden)
      .refreshable { await screen.refresh() }
    case .failed(let message):
      LoadFailure(message: message) { await screen.refresh() }
    }
  }

  private func summary(_ offer: Offer) -> some View {
    Section {
      VStack(alignment: .leading, spacing: 8) {
        Text(offer.equipment.name)
          .font(.title2.bold())
          .accessibilityAddTraits(.isHeader)
        Pill(offer.urgency.label, tone: offer.urgency.isUrgent ? .danger : .neutral)
        Text(offer.dateLabel)
          .font(.subheadline)
          .foregroundStyle(Color(.inkMuted))
      }
      .padding(.vertical, 4)
      Label(offer.location, systemImage: "mappin.and.ellipse")
      LabeledContent("Vous percevez pour le déplacement") {
        Text(offer.fee)
          .fontWeight(.semibold)
          .foregroundStyle(Color(.ink))
      }
      if offer.isFeeIncreased, offer.canAccept {
        Text("Le client a accepté d'augmenter les frais de déplacement pour trouver un technicien.")
          .font(.subheadline)
      }
    } footer: {
      if offer.canAccept {
        Text("L'adresse exacte et le contact sur place s'affichent une fois la demande acceptée.")
      }
    }
  }

  @ViewBuilder private func response(_ offer: Offer) -> some View {
    if let error = screen.error {
      Section { FormError(message: error) }
    }
    if let missionID = offer.assignmentID {
      Section {
        PrimaryButton("Voir la mission", icon: "wrench.and.screwdriver") { onAccepted(missionID) }
          .listRowInsets(EdgeInsets())
          .listRowBackground(Color.clear)
      }
    }
    if offer.canAccept {
      let isOffline = presence.status?.isOnline == false
      Section {
        PrimaryButton(
          isOffline ? "Passer en ligne et accepter" : "Accepter la demande",
          isRunning: screen.isResponding
        ) { await screen.accept() }
        .listRowInsets(EdgeInsets())
        .listRowBackground(Color.clear)
      } footer: {
        if isOffline {
          Text("Vous êtes hors ligne : il faut être en ligne pour accepter une demande.")
        }
      }
    }
    if offer.canDecline {
      Section {
        Button("Décliner") { isDeclining = true }
          .frame(maxWidth: .infinity, minHeight: 44)
          .disabled(screen.isResponding)
          .alert("Décliner cette proposition ?", isPresented: $isDeclining) {
            Button("Décliner", role: .destructive) {
              Task { await screen.decline() }
            }
            Button("Garder la proposition", role: .cancel) {}
          } message: {
            Text("Elle ne vous sera plus proposée.")
          }
      }
    }
  }
}

/// Fiche de l'équipement en panne, partagée par la proposition et la mission.
struct EquipmentSection: View {
  let equipment: EquipmentSheet

  var body: some View {
    if !equipment.facts.isEmpty {
      Section("Équipement") {
        ForEach(equipment.facts) { fact in
          VStack(alignment: .leading, spacing: 2) {
            Text(fact.label)
              .font(.subheadline)
              .foregroundStyle(Color(.inkMuted))
            Text(fact.value)
          }
          .accessibilityElement(children: .combine)
        }
      }
    }
  }
}
