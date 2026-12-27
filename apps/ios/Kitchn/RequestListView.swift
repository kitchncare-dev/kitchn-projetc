import KitchnCore
import SwiftUI

/// Demandes d'intervention, comme sur le site : en cours, clôturées, brouillons.
struct RequestListView: View {
  /// La liste se relit seulement quand elle est visible, et repart quand la vue change.
  private struct Following: Equatable {
    let view: RequestList.View
    let isActive: Bool
  }

  private let session: AppSession
  private let organization: Organization
  @State private var list: RequestList
  @State private var isCreating = false
  /// Résultat de la feuille, appliqué une fois qu'elle est fermée
  @State private var outcome: NewRequestForm.Outcome?
  @State private var sentRequestID: String?
  @Environment(\.scenePhase) private var scenePhase

  init(session: AppSession, organization: Organization) {
    self.session = session
    self.organization = organization
    _list = State(initialValue: RequestList(session: session, organizationID: organization.id))
  }

  var body: some View {
    List {
      Section {
        Picker("Afficher les demandes", selection: $list.view) {
          ForEach(RequestList.View.allCases, id: \.self) { Text($0.label) }
        }
        .pickerStyle(.segmented)
        .listRowInsets(EdgeInsets())
        .listRowBackground(Color.clear)
      }
      if case .loaded(let content) = list.state {
        if let warning = content.warning { WarningRow(message: warning) }
        ForEach(content.requests) { request in
          Section {
            NavigationLink(value: request.id) {
              RequestRow(
                request: request, showsEstablishment: content.hasSeveralEstablishments)
            }
          }
        }
        if content.hasMore {
          ProgressView()
            .accessibilityLabel("Chargement de la suite")
            .frame(maxWidth: .infinity)
            .listRowBackground(Color.clear)
            .task(id: content.requests.count) { await list.loadMore() }
        }
      }
    }
    .listSectionSpacing(12)
    .scrollContentBackground(.hidden)
    .background(Color(.paper))
    .overlay { placeholder }
    .navigationTitle("Demandes")
    .navigationDestination(for: String.self) { tracking($0) }
    .navigationDestination(item: $sentRequestID) { tracking($0) }
    .toolbar {
      if organization.canCreateRequests {
        ToolbarItem(placement: .primaryAction) {
          Button("Nouvelle demande", systemImage: "plus") { isCreating = true }
        }
      }
    }
    .sheet(isPresented: $isCreating, onDismiss: showOutcome) {
      NewRequestView(session: session, organizationID: organization.id) { outcome = $0 }
    }
    .refreshable { await list.refresh() }
    .task(id: Following(view: list.view, isActive: scenePhase == .active)) {
      if scenePhase == .active { await list.follow() }
    }
  }

  private func tracking(_ id: String) -> some View {
    RequestTrackingView(session: session, organizationID: organization.id, requestID: id)
  }

  /// Envoyée : son suivi s'ouvre. Gardée : elle apparaît dans les brouillons.
  private func showOutcome() {
    switch outcome {
    case .sent(let requestID): sentRequestID = requestID
    case .keptAsDraft:
      if list.view == .drafts { Task { await list.refresh() } } else { list.view = .drafts }
    case nil: break
    }
    outcome = nil
  }

  @ViewBuilder private var placeholder: some View {
    switch list.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .loaded(let content) where content.requests.isEmpty:
      ContentUnavailableView(
        emptyTitle, systemImage: "list.clipboard", description: Text(emptyText)
      )
      .allowsHitTesting(false)
    case .loaded:
      EmptyView()
    case .failed(let message):
      LoadFailure(message: message) { await list.refresh() }
    }
  }

  private var emptyTitle: String {
    switch list.view {
    case .active: "Aucune demande en cours"
    case .closed: "Aucune demande clôturée"
    case .drafts: "Aucun brouillon"
    }
  }

  private var emptyText: String {
    switch list.view {
    case .active:
      "Vos demandes envoyées apparaîtront ici, avec leur avancement."
    case .closed: "Les demandes terminées ou annulées apparaîtront ici, la plus récente en premier."
    case .drafts: "Une demande commencée et pas encore envoyée apparaîtra ici."
    }
  }
}

private struct RequestRow: View {
  let request: ServiceRequest
  let showsEstablishment: Bool

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(request.equipment.name)
        .font(.headline)
      RequestPills(label: request.status.label, request: request)
      VStack(alignment: .leading, spacing: 2) {
        if showsEstablishment { Text(request.establishment.name) }
        if let urgency = request.urgencyLabel { Text(urgency) }
        Text(request.dateLabel)
      }
      .font(.subheadline)
      .foregroundStyle(Color(.inkMuted))
      if let decision = request.pendingDecision {
        Label(decision, systemImage: "exclamationmark.circle")
          .font(.subheadline.weight(.medium))
          .foregroundStyle(Color.accentColor)
      }
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)
  }
}
