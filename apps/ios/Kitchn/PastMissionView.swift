import KitchnCore
import SwiftUI

/// Mission terminée : ce qui a été fait, l'avis du client et les messages.
struct PastMissionView: View {
  private let session: AppSession
  @State private var screen: PastMissionScreen
  @State private var library: MediaLibrary
  @State private var isShowingQuote = false
  @State private var isReportingReview = false

  init(session: AppSession, mission: PastMission) {
    self.session = session
    _screen = State(initialValue: PastMissionScreen(session: session, mission: mission))
    _library = State(initialValue: MediaLibrary(session: session))
  }

  var body: some View {
    Screen {
      if screen.isIncomplete {
        WarningRow(
          message: "Une partie n'a pas pu être lue. Tirez l'écran vers le bas pour réessayer.")
      }
      summary
      if let details = screen.details {
        if let received = details.review {
          ReviewSection(title: "Avis du client", review: received.review)
          if let status = received.reportStatus { Section { Text(status) } }
          if received.canReport {
            Section {
              Button("Signaler cet avis") { isReportingReview = true }
                .bare()
            }
          }
        }
        if let report = details.intervention {
          InterventionReportSection(
            report: report, before: screen.photos(.before), after: screen.photos(.after),
            library: library)
        }
        if let quote = details.quote {
          Section("Devis") {
            Button {
              isShowingQuote = true
            } label: {
              LabeledContent(quote.technicianTitle, value: quote.total)
            }
            .buttonStyle(.open)
            .accessibilityHint("Ouvre le devis")
          }
        }
        if let diagnosis = details.diagnosis {
          Section("Votre rapport") {
            Text(diagnosis.title)
              .font(.emphasis)
            Text(diagnosis.findings)
          }
        }
      } else {
        LoadingView()
      }
      Section {
        MessagesRow(
          session: session, conversation: screen.conversation,
          counterpart: screen.mission.place.name ?? "Messages", unread: screen.unreadMessages,
          library: library)
      }
      Section("Lieu") {
        VStack(alignment: .leading, spacing: 2) {
          if let name = screen.mission.place.name {
            Text(name)
              .font(.emphasis)
          }
          Text(screen.mission.place.address)
        }
        .accessibilityElement(children: .combine)
      }
      Section("Panne décrite par le client") { Text(screen.mission.description) }
    }
    .background(Color(.paper))
    .navigationTitle("Mission terminée")
    .navigationBarTitleDisplayMode(.inline)
    .sheet(isPresented: $isReportingReview) {
      ReportReviewView(reporter: screen) { await screen.reportReview(reason: $0) }
    }
    .sheet(isPresented: $isShowingQuote) {
      if let quote = screen.details?.quote { TechnicianQuoteView(quote: quote) }
    }
    .refreshable { await screen.refresh() }
    .task { await screen.refresh() }
  }

  @ViewBuilder private var summary: some View {
    VStack(alignment: .leading, spacing: 12) {
      CardHeading(name: screen.mission.equipmentName, font: .pageTitle)
        .accessibilityAddTraits(.isHeader)
      if let outcome = screen.mission.outcome { Pill(outcome, tone: .success) }
      Text(screen.mission.completed)
        .font(.meta)
        .foregroundStyle(Color(.inkMuted))
    }
    .bare()
    Section {
      LabeledContent("Acceptée le", value: screen.mission.accepted)
      if let fee = screen.mission.fee { LabeledContent("Perçu pour le déplacement", value: fee) }
    }
  }
}
