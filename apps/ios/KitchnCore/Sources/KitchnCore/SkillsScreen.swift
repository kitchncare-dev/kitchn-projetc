import Foundation
import Observation

/// Catégorie du catalogue, avec ses sous-catégories (`CategoryTreeDto`).
public struct SkillCategory: Decodable, Equatable, Identifiable, Sendable {
  public let id: String
  public let name: String
  let children: [SkillCategory]
}

/// Type d'équipement du catalogue (`EquipmentTypeDto`).
public struct SkillType: Decodable, Equatable, Identifiable, Sendable {
  public let id: String
  public let name: String
  let categoryID: String

  enum CodingKeys: String, CodingKey {
    case id, name
    case categoryID = "category_id"
  }
}

/// Compétences enregistrées (extrait de `TechnicianCoverageDto`).
struct Skills: Decodable, Equatable, Sendable {
  struct Item: Decodable, Equatable, Sendable { let id: String }

  struct Choices: Decodable, Equatable, Sendable {
    let categories: [Item]
    let types: [Item]

    enum CodingKeys: String, CodingKey {
      case categories
      case types = "equipment_types"
    }
  }

  let skills: Choices
  let allowedActions: [String]

  enum CodingKeys: String, CodingKey {
    case skills
    case allowedActions = "allowed_actions"
  }
}

struct SkillsInput: Encodable, Equatable, Sendable {
  let categoryIDs: [String]
  let typeIDs: [String]

  enum CodingKeys: String, CodingKey {
    case categoryIDs = "category_ids"
    case typeIDs = "equipment_type_ids"
  }
}

/// Compétences du technicien. Une catégorie cochée couvre ses sous-catégories et leurs types.
@MainActor
@Observable
public final class SkillsScreen {
  public enum State: Equatable, Sendable {
    case loading
    case loaded
    case failed(message: String)
  }

  /// Catégorie et sa profondeur dans l'arbre
  public struct Row: Equatable, Identifiable, Sendable {
    public let category: SkillCategory
    public let depth: Int
    public var id: String { category.id }
  }

  public private(set) var state = State.loading
  public private(set) var rows: [Row] = []
  public private(set) var canEdit = false
  public private(set) var isSaving = false
  public private(set) var isSaved = false
  public private(set) var error: String?
  public var search = ""
  private var tree: [SkillCategory] = []
  private var types: [SkillType] = []
  private var categoryIDs: Set<String> = []
  private var typeIDs: Set<String> = []
  private var saved: SkillsInput?
  private let session: AppSession

  public init(session: AppSession) { self.session = session }

  /// Comprises dans une catégorie parente cochée
  private var covered: Set<String> {
    func walk(_ categories: [SkillCategory], isCovered: Bool) -> [String] {
      categories.flatMap { category in
        (isCovered ? [category.id] : [])
          + walk(category.children, isCovered: isCovered || categoryIDs.contains(category.id))
      }
    }
    return Set(walk(tree, isCovered: false))
  }

  /// Types à cocher un à un : ceux qu'aucune catégorie choisie ne couvre
  private var remainingTypes: [SkillType] {
    let chosen = covered.union(categoryIDs)
    return types.filter { !chosen.contains($0.categoryID) }
  }

  public var hasRemainingTypes: Bool { !remainingTypes.isEmpty }

  public var shownTypes: [SkillType] {
    let search = search.trimmingCharacters(in: .whitespaces)
    let french = Locale(identifier: "fr_FR")
    return remainingTypes.filter {
      search.isEmpty
        || $0.name.range(
          of: search, options: [.caseInsensitive, .diacriticInsensitive], locale: french) != nil
    }
    .sorted { $0.name.compare($1.name, locale: french) == .orderedAscending }
  }

  public func isCovered(_ category: SkillCategory) -> Bool { covered.contains(category.id) }

  public func isChosen(_ category: SkillCategory) -> Bool {
    categoryIDs.contains(category.id) || isCovered(category)
  }

  public func isChosen(_ type: SkillType) -> Bool { typeIDs.contains(type.id) }

  public func set(_ category: SkillCategory, isChosen: Bool) {
    if isChosen { categoryIDs.insert(category.id) } else { categoryIDs.remove(category.id) }
  }

  public func set(_ type: SkillType, isChosen: Bool) {
    if isChosen { typeIDs.insert(type.id) } else { typeIDs.remove(type.id) }
  }

  /// Ce qu'une catégorie cochée couvre déjà n'est pas envoyé.
  private var input: SkillsInput {
    let remaining = Set(remainingTypes.map(\.id))
    return SkillsInput(
      categoryIDs: categoryIDs.subtracting(covered).sorted(),
      typeIDs: typeIDs.intersection(remaining).sorted())
  }

  public var hasChanges: Bool { saved != nil && saved != input }
  public var isEmpty: Bool { categoryIDs.isEmpty && typeIDs.isEmpty }

  public func refresh() async {
    if case .failed = state { state = .loading }
    async let skills = session.api.skills()
    async let categories = session.api.skillCategories()
    async let types = session.api.skillTypes()
    do {
      let (skills, categories, types) = try await (skills, categories, types)
      // Une saisie en cours a le dernier mot
      let keepsChoices = hasChanges || isSaving
      tree = categories
      rows = Self.rows(categories, depth: 0)
      self.types = types
      canEdit = skills.allowedActions.contains("update")
      if !keepsChoices {
        // L'API refuserait un élément retiré du catalogue
        categoryIDs = Set(skills.skills.categories.map(\.id)).intersection(rows.map(\.id))
        typeIDs = Set(skills.skills.types.map(\.id)).intersection(types.map(\.id))
        saved = input
      }
      state = .loaded
    } catch {
      guard !Task.isCancelled, let error = error as? APIError else { return }
      if error == .sessionEnded { return session.end() }
      if state == .loaded {
        self.error = error.message
      } else {
        state = .failed(message: error.message)
      }
    }
  }

  private static func rows(_ categories: [SkillCategory], depth: Int) -> [Row] {
    categories.flatMap {
      [Row(category: $0, depth: depth)] + rows($0.children, depth: depth + 1)
    }
  }

  public func save() async {
    guard !isSaving else { return }
    let input = input
    isSaving = true
    isSaved = false
    error = nil
    defer { isSaving = false }
    do throws(APIError) {
      try await session.api.save(skills: input)
      saved = input
      isSaved = true
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
    }
  }
}
