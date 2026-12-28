import Foundation

/// Personne connectée (`MeDto`).
public struct User: Decodable, Equatable, Sendable {
  public let id: String
  public let email: String
  public let emailVerified: Bool
  public let firstName: String
  public let lastName: String
  /// Mot de passe provisoire, donné par une société : à remplacer avant toute autre action
  public let mustChoosePassword: Bool
  /// Versions des documents légaux pas encore acceptées
  let pendingLegalIDs: [String]

  public var fullName: String { "\(firstName) \(lastName)" }

  enum CodingKeys: String, CodingKey {
    case id, email
    case emailVerified = "email_verified"
    case firstName = "first_name"
    case lastName = "last_name"
    case mustChoosePassword = "provisional_account"
    case pendingLegalIDs = "pending_legal_document_ids"
  }
}

/// Organisation dont la personne est membre (`MyOrganizationDto`).
public struct Organization: Decodable, Equatable, Identifiable, Sendable {
  public let id: String
  public let type: String
  public let legalName: String
  public let tradeName: String?
  public let role: String
  let permissions: [String]
  /// Indépendant, société ou service technique d'un CHR ; `nil` pour un restaurateur
  let technicianStructure: String?

  /// Le rôle de la personne lui donne accès aux demandes d'intervention.
  public var canReadRequests: Bool { permissions.contains("request.read") }

  public var canCreateRequests: Bool { permissions.contains("request.create") }

  public var canReadEquipment: Bool { permissions.contains("equipment.read") }

  public var canManageEquipment: Bool { permissions.contains("equipment.manage") }

  /// Créer un rangement, nécessaire au premier équipement d'un établissement.
  public var canManageLibraries: Bool { permissions.contains("library.manage") }

  /// La personne gère les comptes des techniciens de l'organisation.
  public var managesTeam: Bool {
    permissions.contains("technician.manage")
      && ["COMPANY", "CHR"].contains(technicianStructure)
  }

  public var name: String { tradeName ?? legalName }

  /// Une valeur inconnue (ajoutée à l'API après cette version) garde un libellé neutre.
  public var spaceLabel: String {
    Space(rawValue: type)?.label ?? "Organisation"
  }

  public var roleLabel: String {
    switch role {
    case "CUSTOMER_OWNER", "TECHNICIAN_OWNER": "Propriétaire"
    case "CUSTOMER_MANAGER": "Responsable"
    case "CUSTOMER_EMPLOYEE": "Employé"
    case "TECHNICIAN_MEMBER": "Technicien"
    default: "Membre"
    }
  }

  enum CodingKeys: String, CodingKey {
    case id, type, role, permissions
    case legalName = "legal_name"
    case tradeName = "trade_name"
    case technicianStructure = "technician_structure"
  }
}

public enum Space: String, CaseIterable, Sendable {
  case customer = "CUSTOMER"
  case technician = "TECHNICIAN"

  public var label: String {
    switch self {
    case .customer: "Espace restaurateur"
    case .technician: "Espace technicien"
    }
  }
}

public struct Account: Equatable, Sendable {
  public let user: User
  public let organizations: [Organization]

  /// Organisations de l'espace restaurateur.
  public var customerOrganizations: [Organization] {
    organizations.filter { $0.type == "CUSTOMER" }
  }

  /// Espaces ouverts à la personne ; un artisan peut aussi tenir un restaurant.
  public var spaces: [Space] {
    Space.allCases.filter { space in organizations.contains { $0.type == space.rawValue } }
  }
}

struct Page<Item: Decodable & Sendable>: Decodable, Sendable {
  let items: [Item]
}
