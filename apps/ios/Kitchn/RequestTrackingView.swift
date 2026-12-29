import KitchnCore
import SwiftUI

/// Suivi d'une demande et décisions de la personne. Le devis s'ouvre dans une feuille (`QuoteView`).
struct RequestTrackingView: View {
  /// La demande se relit quand l'écran revient, et après une décision qui la remet en mouvement.
  private struct Following: Equatable {
    let isActive: Bool
    let restarts: Int
  }

  private let session: AppSession
  private let organization: Organization
  private let requestID: String
  @State private var screen: RequestScreen
  @State private var library: MediaLibrary
  @State private var isResuming = false
  /// Brouillon envoyé ou modifié depuis cet écran
  @State private var savedDrafts = 0
  @State private var isShowingQuote = false
  @State private var isReviewing = false
  @State private var isCancelling = false
  @State private var isDeleting = false
  @State private var reason = ""
  @Environment(\.dismiss) private var dismiss
  @Environment(\.scenePhase) private var scenePhase

  init(session: AppSession, organization: Organization, requestID: String) {
    self.session = session
    self.organization = organization
    self.requestID = requestID
    _screen = State(initialValue: RequestScreen(session: session, requestID: requestID))
    _library = State(initialValue: MediaLibrary(session: session))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Suivi")
      .navigationBarTitleDisplayMode(.inline)
      .task(
        id: Following(isActive: scenePhase == .active, restarts: screen.restarts + savedDrafts)
      ) {
        if scenePhase == .active, !screen.isDeleted { await screen.follow() }
      }
      .onChange(of: screen.isDeleted) { dismiss() }
      .sheet(isPresented: $isResuming) {
        NewRequestView(session: session, organization: organization, draftID: requestID) { _ in
          savedDrafts += 1
        }
      }
      // Une feuille, et non un écran empilé : le suivi continue de se relire derrière
      .sheet(isPresented: $isShowingQuote, onDismiss: screen.clearError) {
        QuoteView(screen: screen)
      }
      .sheet(isPresented: $isReviewing, onDismiss: screen.clearError) {
        if case .loaded(let tracking, _) = screen.state, let review = tracking.closing?.review {
          ReviewView(
            screen: screen, technician: tracking.details.technicianName ?? "votre technicien",
            notice: review.notice)
        }
      }
  }

  @ViewBuilder private var content: some View {
    switch screen.state {
    case .loading:
      LoadingScreen()
    case .loaded(let tracking, let warning):
      Screen {
        if let warning { WarningRow(message: warning) }
        summary(tracking)
        decisions(tracking)
        if let closing = tracking.closing {
          ClosingSections(closing: closing, tracking: tracking, library: library) {
            isReviewing = true
          }
        }
        quote(tracking)
        startCode(tracking)
        if let diagnosis = tracking.diagnosis {
          Section("Diagnostic") {
            VStack(alignment: .leading, spacing: 4) {
              Text(diagnosis.title)
                .font(.emphasis)
              Text(diagnosis.findings)
            }
          }
        }
        Section("Étapes") {
          VStack(alignment: .leading, spacing: 0) {
            ForEach(tracking.steps) { step in
              StepRow(step: step, isLast: step.id == tracking.steps.last?.id)
            }
          }
        }
        Section("Panne décrite") {
          Text(tracking.details.description)
          if !tracking.attachments.isEmpty {
            MediaStrip(media: tracking.attachments, library: library)
          }
        }
        closing(tracking)
      }
      .refreshable { await screen.refresh() }
    case .failed(let message):
      FailureScreen(message: message) { await screen.refresh() }
    }
  }

  @ViewBuilder private func summary(_ tracking: RequestTracking) -> some View {
    VStack(alignment: .leading, spacing: 12) {
      CardHeading(name: tracking.request.equipment.name, font: .pageTitle)
        .accessibilityAddTraits(.isHeader)
      RequestPills(label: tracking.phase, request: tracking.request)
      if let arrival = tracking.arrival {
        Label(arrival, systemImage: "car")
          .font(.emphasis)
      }
    }
    .bare()
    Section {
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
      if tracking.hasConversation {
        MessagesRow(
          session: session, conversation: .request(requestID),
          counterpart: tracking.details.technicianName ?? "Messages",
          unread: tracking.unreadMessages, library: library
        )
        .ruled()
      }
    }
  }

  /// Ce que la demande attend de la personne : un seul bouton principal à la fois.
  @ViewBuilder private func decisions(_ tracking: RequestTracking) -> some View {
    let request = tracking.request
    let asksHigherFee = request.allows(.acceptPriceIncrease)
    if let error = screen.decisionError {
      Section { FormError(message: error) }
    }
    if request.allows(.submit) {
      Section {
        PrimaryButton("Reprendre le brouillon") { isResuming = true }
          .bare()
      }
    }
    if asksHigherFee {
      Section {
        Text("Des frais de déplacement plus élevés peuvent convaincre d'autres techniciens.")
        PrimaryButton(
          tracking.details.increasedFee.map { "Accepter \($0)" } ?? "Accepter",
          isRunning: screen.isDeciding
        ) { await screen.decide(.acceptPriceIncrease) }
        secondaryButton("Garder le prix actuel", .declinePriceIncrease)
      } header: {
        Text("Aucun technicien n'a répondu")
      }
    }
    if request.allows(.relaunch) {
      let title =
        tracking.relaunchFee.map { "Relancer la recherche (\($0))" } ?? "Relancer la recherche"
      Section {
        Text(
          "La recherche repart des techniciens les plus proches, avec les frais de déplacement du moment."
        )
        if asksHigherFee {
          secondaryButton(title, .relaunch)
        } else {
          PrimaryButton(title, icon: "arrow.clockwise", isRunning: screen.isDeciding) {
            await screen.decide(.relaunch)
          }
        }
      } header: {
        Text("Aucun technicien disponible")
      }
    }
  }

  /// Mis en avant tant qu'il attend une réponse, simple ligne ensuite.
  @ViewBuilder private func quote(_ tracking: RequestTracking) -> some View {
    if tracking.isQuoteUnavailable {
      WarningRow(message: "Devis indisponible. Tirez l'écran vers le bas pour réessayer.")
    }
    if let quote = tracking.quote {
      Section("Devis") {
        VStack(alignment: .leading, spacing: 4) {
          Text(quote.title)
            .font(.emphasis)
          if let slot = quote.slot { Label(slot, systemImage: "clock") }
          if quote.awaitsDecision, let explanation = quote.explanation {
            Text(explanation)
              .font(.meta)
              .foregroundStyle(Color(.inkMuted))
          }
        }
        .accessibilityElement(children: .combine)
        LabeledContent("Réparation TTC", value: quote.total)
        if quote.awaitsDecision {
          PrimaryButton("Lire le devis et répondre") { isShowingQuote = true }
        } else {
          Button("Lire le devis") { isShowingQuote = true }
        }
      }
    }
  }

  private func secondaryButton(_ title: String, _ decision: RequestScreen.Decision) -> some View {
    Button(title) {
      Task { await screen.decide(decision) }
    }
    .disabled(screen.isDeciding)
  }

  /// Supprimer un brouillon ou une demande sans technicien, sinon l'annuler.
  @ViewBuilder private func closing(_ tracking: RequestTracking) -> some View {
    if tracking.request.allows(.delete) {
      let what = tracking.request.status == .draft ? "le brouillon" : "la demande"
      Section {
        Button("Supprimer \(what)", role: .destructive) { isDeleting = true }
          .disabled(screen.isDeciding)
          .bare()
          .alert("Supprimer \(what) ?", isPresented: $isDeleting) {
            Button("Supprimer", role: .destructive) {
              Task { await screen.decide(.delete) }
            }
            Button("Garder", role: .cancel) {}
          } message: {
            Text("Vous pourrez créer une nouvelle demande pour cet équipement.")
          }
      }
    } else if tracking.request.allows(.cancel) {
      Section {
        Button("Annuler la demande", role: .destructive) { isCancelling = true }
          .disabled(screen.isDeciding)
          .bare()
          .alert("Annuler cette demande ?", isPresented: $isCancelling) {
            TextField("Motif (facultatif)", text: $reason)
            Button("Annuler la demande", role: .destructive) {
              Task { await screen.decide(.cancel(reason: reason)) }
            }
            Button("Retour", role: .cancel) {}
          } message: {
            // Un technicien attribué ne s'annule que s'il est en retard (règle R24)
            if tracking.request.status == .assigned {
              Text("Le technicien est en retard : l'annulation est sans frais. Il est prévenu.")
            }
          }
      }
    }
  }

  @ViewBuilder private func startCode(_ tracking: RequestTracking) -> some View {
    if let code = tracking.startCode {
      Section {
        VStack(alignment: .leading, spacing: 4) {
          Text(code.title)
            .font(.meta)
            .foregroundStyle(Color(.inkMuted))
          Text(code.code)
            .font(.figure)
            .tracking(4)
            .foregroundStyle(Color(.ink))
            // Lu chiffre par chiffre
            .accessibilityLabel(code.code.map(String.init).joined(separator: " "))
          Text(code.help)
            .font(.meta)
            .foregroundStyle(code.isLocked ? Color(.danger) : Color(.inkMuted))
        }
        .padding(.vertical, 4)
        if code.canRenew {
          PrimaryButton("Créer un nouveau code", isRunning: screen.isDeciding) {
            await screen.decide(.renewStartCode)
          }
        }
      }
    } else if tracking.isStartCodeUnavailable {
      WarningRow(
        message: "Code de démarrage indisponible. Tirez l'écran vers le bas pour réessayer.")
    }
  }
}

/// Étape reliée à la suivante par un filet, comme le fil du site.
private struct StepRow: View {
  let step: RequestStep
  let isLast: Bool

  var body: some View {
    HStack(alignment: .top, spacing: 12) {
      Image(systemName: "checkmark.circle")
        .foregroundStyle(Color(.ink))
        .frame(width: 24, height: 24)
      VStack(alignment: .leading, spacing: 2) {
        Text(step.title)
          .font(.emphasis)
        if let detail = step.detail { Text(detail) }
        Text(step.date.dayAndTime)
          .font(.meta)
          .foregroundStyle(Color(.inkMuted))
      }
      .padding(.bottom, isLast ? 0 : 20)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(alignment: .topLeading) {
      if !isLast {
        Rectangle()
          .fill(Color(.hairline))
          .frame(width: 1)
          .padding(.leading, 11.5)
          .padding(.top, 28)
          .padding(.bottom, 4)
      }
    }
    .accessibilityElement(children: .combine)
  }
}
