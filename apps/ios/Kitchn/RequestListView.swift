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
  @State private var list: RequestList
  @Environment(\.scenePhase) private var scenePhase

  init(session: AppSession, organizationID: String) {
    self.session = session
    _list = State(initialValue: RequestList(session: session, organizationID: organizationID))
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
    .navigationDestination(for: String.self) { id in
      RequestTrackingView(session: session, requestID: id)
    }
    .refreshable { await list.refresh() }
    .task(id: Following(view: list.view, isActive: scenePhase == .active)) {
      if scenePhase == .active { await list.follow() }
    }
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
      "Vos demandes envoyées apparaîtront ici, avec leur avancement. Pour l'instant, une demande se crée depuis le site."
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
