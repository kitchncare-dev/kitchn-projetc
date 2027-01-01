import KitchnCore
import SwiftUI

/// Fiche d'un équipement : informations, photos et documents, demande d'intervention.
struct EquipmentView: View {
  private let session: AppSession
  private let organization: Organization
  @State private var screen: EquipmentScreen
  @State private var library: MediaLibrary
  @State private var isRequesting = false
  @State private var isEditing = false
  @State private var isMoving = false
  @State private var isArchiving = false
  /// Demande partie de cette fiche
  @State private var requestNotice: String?

  init(session: AppSession, organization: Organization, equipmentID: String) {
    self.session = session
    self.organization = organization
    _screen = State(initialValue: EquipmentScreen(session: session, equipmentID: equipmentID))
    _library = State(initialValue: MediaLibrary(session: session))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Équipement")
      .navigationBarTitleDisplayMode(.inline)
      .task { await screen.refresh() }
  }

  @ViewBuilder private var content: some View {
    switch screen.state {
    case .loading:
      LoadingScreen()
    case .failed(let message):
      FailureScreen(message: message) { await screen.refresh() }
    case .loaded(let content):
      page(content)
    }
  }

  private func page(_ content: EquipmentScreen.Content) -> some View {
    let record = content.record
    return Screen {
      Section {
        VStack(alignment: .leading, spacing: 8) {
          CardHeading(name: record.title, font: .pageTitle)
            .accessibilityAddTraits(.isHeader)
          Text(record.place)
            .font(.meta)
            .foregroundStyle(Color(.inkMuted))
          if record.isArchived { Pill("Archivé", tone: .neutral) }
        }
        .bare()
        if let error = screen.error { FormError(message: error) }
        if let requestNotice { Label(requestNotice, systemImage: "checkmark") }
      }
      if !record.isArchived, organization.canCreateRequests {
        Section {
          PrimaryButton("Demander une intervention", icon: "wrench.and.screwdriver") {
            isRequesting = true
          }
          .bare()
        }
      }
      if !content.facts.isEmpty || record.description != nil {
        Section("Informations") {
          ForEach(content.facts) { LabeledContent($0.label, value: $0.value) }
          if let description = record.description { Text(description) }
        }
      }
      EquipmentDocumentsSection(
        screen: screen, documents: content.documents, canAdd: record.canAddDocument,
        library: library)
      Section {
        NavigationLink {
          EquipmentHistoryView(session: session, equipment: record)
        } label: {
          Label("Historique", systemImage: "clock.arrow.circlepath")
            .font(.emphasis)
        }
        .buttonStyle(.open)
      }
      management(record)
    }
    .refreshable { await screen.refresh() }
    .sheet(isPresented: $isEditing) {
      EquipmentEditView(session: session, organizationID: organization.id, record: record) {
        saved in
        Task { await screen.show(saved) }
      }
    }
    .sheet(isPresented: $isMoving) {
      EquipmentMoveView(screen: screen, organizationID: organization.id)
    }
    .sheet(isPresented: $isRequesting) {
      NewRequestView(session: session, organization: organization, equipment: record) { outcome in
        requestNotice =
          switch outcome {
          case .sent: "Demande envoyée : suivez-la dans l'onglet Demandes."
          case .keptAsDraft: "Demande gardée dans vos brouillons."
          }
      }
    }
    .alert("Archiver cet équipement ?", isPresented: $isArchiving) {
      Button("Archiver", role: .destructive) { Task { await screen.setArchived(true) } }
      Button("Retour", role: .cancel) {}
    } message: {
      Text(
        "Il ne sera plus proposé dans vos demandes. Son historique et ses documents sont gardés.")
    }
  }

  @ViewBuilder private func management(_ record: EquipmentRecord) -> some View {
    if record.canUpdate || record.canArchive || record.canRestore {
      Section {
        if record.canUpdate {
          Button("Scanner la plaque", systemImage: "text.viewfinder") { isEditing = true }
            .bare()
          Button("Modifier la fiche") { isEditing = true }
            .bare()
        }
        if record.canMove {
          Button("Déplacer") { isMoving = true }
        }
        if record.canArchive {
          Button("Archiver", role: .destructive) { isArchiving = true }
            .bare()
        }
        if record.canRestore {
          Button("Restaurer") { Task { await screen.setArchived(false) } }
            .bare()
        }
      }
      .disabled(screen.isChanging)
    }
  }
}

private struct EquipmentDocumentsSection: View {
  let screen: EquipmentScreen
  let documents: [EquipmentDocument]?
  let canAdd: Bool
  let library: MediaLibrary
  /// PDF choisi, dont il reste à dire la nature
  @State private var paper: UploadedFile?
  @State private var isChoosingKind = false

  var body: some View {
    Section("Photos et documents") {
      if let documents {
        let photos = documents.filter(\.isPhoto).map(\.media)
        if !photos.isEmpty { MediaStrip(media: photos, library: library) }
        ForEach(documents.filter { !$0.isPhoto }) { document in
          HStack(spacing: 12) {
            MediaTile(media: document.media, library: library, side: 56)
            Text(document.title)
          }
        }
        if documents.isEmpty, !canAdd {
          Text("Aucun document.")
            .foregroundStyle(Color(.inkMuted))
        }
      } else {
        Text("Illisibles pour le moment. Tirez l'écran vers le bas pour réessayer.")
          .foregroundStyle(Color(.inkMuted))
      }
      if let photo = screen.pending {
        HStack(spacing: 12) {
          PhotoThumbnail(photo: photo, side: 56)
          if screen.isChanging {
            ProgressView("Envoi")
          } else {
            Button("Renvoyer") { Task { await screen.resend() } }
            Button("Abandonner", role: .destructive) { screen.discardFile() }
          }
        }
        .buttonStyle(.textLink)
      } else if canAdd {
        PhotoPicker(acceptsPDF: true) { file in
          if file.isPDF {
            paper = file
            isChoosingKind = true
          } else {
            Task { await screen.add(file) }
          }
        } refuse: {
          screen.report($0)
        }
        .confirmationDialog(
          "De quel document s'agit-il ?", isPresented: $isChoosingKind, titleVisibility: .visible,
          presenting: paper
        ) { file in
          ForEach(EquipmentDocument.Kind.papers, id: \.self) { kind in
            Button(kind.label) { Task { await screen.add(file, as: kind) } }
          }
          Button("Annuler", role: .cancel) {}
        }
      }
    }
  }
}

/// Ce qui distingue l'appareil d'un autre. Présenté en feuille.
private struct EquipmentEditView: View {
  @State private var form: EquipmentEditForm
  private let onSaved: @MainActor (EquipmentRecord) -> Void
  @Environment(\.dismiss) private var dismiss

  init(
    session: AppSession, organizationID: String, record: EquipmentRecord,
    onSaved: @escaping @MainActor (EquipmentRecord) -> Void
  ) {
    _form = State(
      initialValue: EquipmentEditForm(
        session: session, organizationID: organizationID, record: record, readCodes: plateCodes))
    self.onSaved = onSaved
  }

  var body: some View {
    NavigationStack {
      Screen {
        if form.plate.status == .idle {
          Section("Plaque signalétique (facultatif)") {
            PhotoPicker {
              form.scan($0)
            } refuse: {
              form.report($0)
            }
          }
        } else {
          PlateStatus(form: form)
        }
        Section {
          LabeledField("Nom, facultatif") { TextField("Four du fond", text: $form.name) }
          LabeledField("Marque") { TextField("Marque", text: $form.brand) }
          PlateNote(form: form, field: .brand)
          LabeledField("Modèle") { TextField("Modèle", text: $form.model) }
          PlateNote(form: form, field: .model)
          LabeledField("Numéro de série") {
            TextField("Numéro de série", text: $form.serialNumber)
              .textInputAutocapitalization(.characters)
          }
          PlateNote(form: form, field: .serial)
          LabeledField("Puissance (kW)") {
            TextField("7,5", text: $form.power).keyboardType(.decimalPad)
          }
          PlateNote(form: form, field: .power)
          LabeledField("Emplacement") {
            TextField("Cuisine, à gauche de la plonge", text: $form.location)
          }
          LabeledField("Description") {
            TextField("Description", text: $form.description, axis: .vertical)
              .lineLimit(2...8)
          }
        }
        .autocorrectionDisabled()
        PlateDetails(plate: form.plate)
          .autocorrectionDisabled()
        Section {
          if let error = form.error { FormError(message: error) }
          PrimaryButton("Enregistrer", isRunning: form.isSaving) {
            guard let saved = await form.save() else { return }
            onSaved(saved)
            dismiss()
          }
          .bare()
        }
      }
      .scrollDismissesKeyboard(.interactively)
      .background(Color(.paper))
      .navigationTitle("Modifier la fiche")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Fermer") { dismiss() }
            .disabled(form.isSaving)
        }
      }
    }
    .interactiveDismissDisabled(form.isSaving)
  }
}
