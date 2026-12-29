import KitchnCore
import SwiftUI

/// Espace restaurateur : un onglet par rubrique.
struct CustomerSpaceView: View {
  let session: AppSession
  let account: Account
  /// Choix gardé sur l'appareil quand la personne est membre de plusieurs restaurants
  @AppStorage("customerOrganization") private var chosenID = ""

  var body: some View {
    TabView {
      Tab("Demandes", systemImage: "list.clipboard") {
        NavigationStack { withOrganizationMenu(requests) }
      }
      if let organization, organization.canReadEquipment {
        Tab("Équipements", systemImage: "refrigerator") {
          NavigationStack {
            withOrganizationMenu(
              EquipmentListView(session: session, organization: organization)
                .id(organization.id))
          }
        }
      }
      if let organization, organization.canReadRequests {
        Tab("Finances", systemImage: "eurosign.circle") {
          NavigationStack {
            withOrganizationMenu(
              FinanceView(session: session, side: .customer(organizationID: organization.id))
                .id(organization.id))
          }
        }
      }
      Tab("Compte", systemImage: "person.crop.circle") {
        AccountView(session: session, account: account)
      }
    }
  }

  private func withOrganizationMenu(_ content: some View) -> some View {
    content.toolbar {
      if account.customerOrganizations.count > 1 {
        ToolbarItem(placement: .topBarLeading) { organizationMenu }
      }
    }
  }

  private var organization: Organization? {
    account.customerOrganizations.first { $0.id == chosenID }
      ?? account.customerOrganizations.first
  }

  @ViewBuilder private var requests: some View {
    if let organization, organization.canReadRequests {
      RequestListView(session: session, organization: organization)
        .id(organization.id)
    } else {
      ContentUnavailableView(
        "Demandes non accessibles", systemImage: "lock",
        description: Text(
          "Votre rôle ne donne pas accès aux demandes d'intervention. Demandez-le à un responsable de votre organisation."
        )
      )
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
    }
  }

  private var organizationMenu: some View {
    Menu {
      ForEach(account.customerOrganizations) { choice in
        Button {
          chosenID = choice.id
        } label: {
          if choice.id == organization?.id {
            Label(choice.name, systemImage: "checkmark")
          } else {
            Text(choice.name)
          }
        }
      }
    } label: {
      Label("Changer de restaurant", systemImage: "building.2")
    }
  }
}
