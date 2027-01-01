import KitchnCore
import SwiftUI

/// Équipements du restaurateur, un établissement à la fois.
struct EquipmentListView: View {
  private let session: AppSession
  private let organization: Organization
  @State private var list: EquipmentList
  @State private var isAdding = false
  /// Résultat du dernier ajout
  @State private var notice: String?

  init(session: AppSession, organization: Organization) {
    self.session = session
    self.organization = organization
    _list = State(initialValue: EquipmentList(session: session, organizationID: organization.id))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Équipements")
      .navigationDestination(for: Equipment.ID.self) { id in
        EquipmentView(session: session, organization: organization, equipmentID: id)
      }
      .toolbar {
        if organization.canManageEquipment, list.establishmentID != nil {
          ToolbarItem(placement: .primaryAction) {
            Button("Ajouter un équipement", systemImage: "plus") { isAdding = true }
          }
        }
      }
      .sheet(isPresented: $isAdding) {
        if let establishmentID = list.establishmentID {
          EquipmentFormView(
            session: session, organizationID: organization.id, establishmentID: establishmentID,
            canCreateLibrary: organization.canManageLibraries
          ) { added in
            notice = added.notice
            Task { await list.refresh() }
          }
        }
      }
      .task { await list.refresh() }
  }

  @ViewBuilder private var content: some View {
    switch list.state {
    case .loading:
      LoadingScreen()
    case .failed(let message):
      FailureScreen(message: message) { await list.refresh() }
    case .noEstablishment:
      Screen {
        EmptyState(
          "Aucun établissement", icon: "building.2",
          message:
            "Un équipement appartient à un établissement. Demandez à un responsable de votre organisation de vous y donner accès."
        )
      }
    case .loaded:
      Screen {
        if let warning = list.warning { WarningRow(message: warning) }
        if let notice { Label(notice, systemImage: "checkmark").bare() }
        if list.establishments.count > 1 {
          MenuField(
            "Établissement", current: list.establishments.name(of: list.establishmentID),
            selection: establishmentID
          ) {
            ForEach(list.establishments) { Text($0.name).tag(Optional($0.id)) }
          }
        }
        if list.equipment.isEmpty {
          empty
        } else if list.found.isEmpty {
          NoResult(search: list.search)
        }
        ForEach(list.found) { equipment in
          Section {
            NavigationLink(value: equipment.id) { EquipmentLabel(equipment: equipment) }
              .buttonStyle(.open)
          }
        }
      }
      .searchable(text: $list.search, prompt: "Nom, marque ou emplacement")
      .refreshable { await list.refresh() }
    }
  }

  private var empty: some View {
    EmptyState(
      "Aucun équipement", icon: "refrigerator",
      message: "Ajoutez vos appareils : une demande d'intervention partira en quelques gestes."
    ) {
      if organization.canManageEquipment {
        Button("Ajouter mon premier équipement") { isAdding = true }
      }
    }
  }

  private var establishmentID: Binding<String?> {
    Binding {
      list.establishmentID
    } set: { id in
      guard let id else { return }
      notice = nil
      Task { await list.choose(establishment: id) }
    }
  }
}

/// Nom d'un équipement, avec de quoi le distinguer d'un autre.
struct EquipmentLabel: View {
  let equipment: Equipment

  var body: some View {
    HStack(spacing: 12) {
      EquipmentIcon(name: equipment.name)
      VStack(alignment: .leading, spacing: 2) {
        Text(equipment.name)
          .font(.cardTitle)
          .foregroundStyle(Color(.ink))
        if let detail = equipment.detail {
          Text(detail)
            .font(.meta)
            .foregroundStyle(Color(.inkMuted))
        }
      }
    }
    .accessibilityElement(children: .combine)
  }
}
