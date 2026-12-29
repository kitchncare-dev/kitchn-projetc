import KitchnCore
import SwiftUI

/// Demandes et missions d'une équipe : la personne qui la gère choisit qui intervient.
struct TeamDispatchView: View {
  /// Ce que la personne s'apprête à confirmer
  private enum Choice {
    case offer(TeamOffer, Teammate)
    case mission(TeamMission, Teammate)

    var title: String {
      switch self {
      case .offer(_, let person): "Confier cette demande à \(person.name) ?"
      case .mission(_, let person): "Confier cette mission à \(person.name) ?"
      }
    }

    var message: String {
      switch self {
      case .offer(_, let person):
        "Le client est prévenu et \(person.firstName) reçoit l'adresse."
      case .mission(let mission, let person):
        "\(person.firstName) la reprend au même prix, avec le même code d'arrivée. \(mission.technician.firstName) et le client sont prévenus."
      }
    }
  }

  @State private var screen: TeamDispatchScreen
  @State private var choice: Choice?
  @State private var isConfirming = false
  @Environment(\.scenePhase) private var scenePhase

  init(session: AppSession, organizationID: String) {
    _screen = State(
      initialValue: TeamDispatchScreen(session: session, organizationID: organizationID))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Répartition")
      .navigationBarTitleDisplayMode(.inline)
      .task(id: scenePhase == .active) {
        if scenePhase == .active { await screen.follow() }
      }
      .alert(choice?.title ?? "", isPresented: $isConfirming, presenting: choice) { choice in
        Button("Confier") { Task { await confirm(choice) } }
        Button("Retour", role: .cancel) {}
      } message: {
        Text($0.message)
      }
  }

  private func ask(_ choice: Choice) {
    self.choice = choice
    isConfirming = true
  }

  private func confirm(_ choice: Choice) async {
    switch choice {
    case .offer(let offer, let person): await screen.assign(offer, to: person)
    case .mission(let mission, let person): await screen.reassign(mission, to: person)
    }
  }

  @ViewBuilder private var content: some View {
    switch screen.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .failed(let message):
      LoadFailure(message: message) { await screen.refresh() }
    case .loaded(let content):
      List {
        if let warning = content.warning { WarningRow(message: warning) }
        if screen.error != nil || screen.notice != nil {
          Section {
            if let error = screen.error { FormError(message: error) }
            if let notice = screen.notice { Label(notice, systemImage: "checkmark") }
          }
        }
        offers(content.offers)
        missions(content.missions)
      }
      .listSectionSpacing(16)
      .scrollContentBackground(.hidden)
      .disabled(screen.isAssigning)
      .refreshable { await screen.refresh() }
    }
  }

  @ViewBuilder private func offers(_ offers: [TeamOffer]) -> some View {
    if offers.isEmpty {
      Section("Demandes en attente") {
        Text("Aucune demande en attente pour l'équipe.")
          .foregroundStyle(Color(.inkMuted))
      }
    }
    ForEach(offers) { item in
      Section {
        VStack(alignment: .leading, spacing: 4) {
          Text(item.offer.equipment.name)
            .font(.headline)
          Pill(item.offer.urgency.label, tone: item.offer.urgency.isUrgent ? .danger : .neutral)
          Text(item.place)
            .font(.subheadline)
            .foregroundStyle(Color(.inkMuted))
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
        ForEach(item.recipients) { person in
          TeammateRow(person: person) { ask(.offer(item, person)) }
        }
      } header: {
        if item.id == offers.first?.id { Text("Demandes en attente") }
      } footer: {
        if item.id == offers.last?.id {
          Text("Choisissez qui intervient, parmi les techniciens en ligne.")
        }
      }
    }
  }

  @ViewBuilder private func missions(_ missions: [TeamMission]) -> some View {
    if missions.isEmpty {
      Section("Missions en cours") {
        Text("Aucune mission en cours dans l'équipe.")
          .foregroundStyle(Color(.inkMuted))
      }
    }
    ForEach(missions) { item in
      Section {
        VStack(alignment: .leading, spacing: 4) {
          Text(item.mission.equipment.name)
            .font(.headline)
          Text(item.progress)
          Text(item.place)
            .font(.subheadline)
            .foregroundStyle(Color(.inkMuted))
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
        if !item.candidates.isEmpty {
          DisclosureGroup("Confier à un collègue") {
            ForEach(item.candidates) { person in
              TeammateRow(person: person) { ask(.mission(item, person)) }
            }
          }
        }
      } header: {
        if item.id == missions.first?.id { Text("Missions en cours") }
      } footer: {
        if item.id == missions.last?.id {
          Text("Une mission peut changer de technicien tant qu'il n'est pas parti.")
        }
      }
    }
  }
}

private struct TeammateRow: View {
  let person: Teammate
  let choose: @MainActor () -> Void

  var body: some View {
    Button(action: choose) {
      HStack(spacing: 12) {
        Text(person.name)
          .foregroundStyle(person.isOnline ? Color.accentColor : Color(.inkMuted))
          .frame(maxWidth: .infinity, alignment: .leading)
        if let detail = person.detail {
          Text(detail)
            .font(.subheadline)
            .monospacedDigit()
            .foregroundStyle(Color(.inkMuted))
        }
      }
      .frame(minHeight: 44)
    }
    .disabled(!person.isOnline)
    .accessibilityHint("Lui confier l'intervention")
  }
}
