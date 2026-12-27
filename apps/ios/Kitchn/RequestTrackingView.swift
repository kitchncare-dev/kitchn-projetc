import KitchnCore
import SwiftUI

/// Suivi d'une demande. Les décisions (devis, frais, annulation) se prennent encore sur le site.
struct RequestTrackingView: View {
  @State private var screen: RequestScreen
  @Environment(\.scenePhase) private var scenePhase

  init(session: AppSession, requestID: String) {
    _screen = State(initialValue: RequestScreen(session: session, requestID: requestID))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Suivi")
      .navigationBarTitleDisplayMode(.inline)
      .task(id: scenePhase) {
        if scenePhase == .active { await screen.follow() }
      }
  }

  @ViewBuilder private var content: some View {
    switch screen.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .loaded(let tracking, let warning):
      List {
        if let warning { WarningRow(message: warning) }
        summary(tracking)
        startCode(tracking)
        Section("Étapes") {
          ForEach(tracking.steps) { StepRow(step: $0) }
        }
        Section("Panne décrite") {
          Text(tracking.details.description)
        }
      }
      .scrollContentBackground(.hidden)
      .refreshable { await screen.refresh() }
    case .failed(let message):
      LoadFailure(message: message) { await screen.refresh() }
    }
  }

  private func summary(_ tracking: RequestTracking) -> some View {
    Section {
      VStack(alignment: .leading, spacing: 8) {
        Text(tracking.request.equipment.name)
          .font(.title2.bold())
          .accessibilityAddTraits(.isHeader)
        RequestPills(label: tracking.phase, request: tracking.request)
        if let arrival = tracking.arrival {
          Text(arrival)
            .fontWeight(.medium)
        }
      }
      .padding(.vertical, 4)
      if let decision = tracking.request.pendingDecision {
        VStack(alignment: .leading, spacing: 4) {
          Label(decision, systemImage: "exclamationmark.circle")
            .fontWeight(.medium)
            .foregroundStyle(Color.accentColor)
          Text("Pour l'instant, répondez depuis le site.")
            .font(.subheadline)
            .foregroundStyle(Color(.inkMuted))
        }
      }
      if let technician = tracking.details.technicianName {
        LabeledContent("Technicien", value: technician)
      }
      LabeledContent("Établissement", value: tracking.request.establishment.name)
      if let urgency = tracking.request.urgencyLabel {
        LabeledContent("Urgence", value: urgency)
      }
      if let fee = tracking.details.travelFee {
        LabeledContent("Déplacement", value: fee)
      }
    }
  }

  @ViewBuilder private func startCode(_ tracking: RequestTracking) -> some View {
    if let code = tracking.startCode {
      Section {
        VStack(alignment: .leading, spacing: 4) {
          Text(code.title)
            .font(.subheadline)
            .foregroundStyle(Color(.inkMuted))
          Text(code.code)
            .font(.largeTitle.bold().monospacedDigit())
            .tracking(4)
            .foregroundStyle(Color(.ink))
            // Lu chiffre par chiffre
            .accessibilityLabel(code.code.map(String.init).joined(separator: " "))
          Text(code.help)
            .font(.subheadline)
            .foregroundStyle(code.isLocked ? Color(.danger) : Color(.inkMuted))
        }
        .padding(.vertical, 4)
      }
    } else if tracking.isStartCodeUnavailable {
      WarningRow(
        message: "Code de démarrage indisponible. Tirez l'écran vers le bas pour réessayer.")
    }
  }
}

private struct StepRow: View {
  let step: RequestStep

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(step.title)
        .fontWeight(.medium)
      if let detail = step.detail { Text(detail) }
      Text(step.date.dayAndTime)
        .font(.subheadline)
        .foregroundStyle(Color(.inkMuted))
    }
    .accessibilityElement(children: .combine)
  }
}
