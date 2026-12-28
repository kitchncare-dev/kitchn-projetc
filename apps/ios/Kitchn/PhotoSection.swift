import ImageIO
import KitchnCore
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

/// Photos d'une demande : choisies dans la photothèque ou prises sur place.
struct PhotoSection: View {
  let form: NewRequestForm
  @State private var picked: [PhotosPickerItem] = []
  @State private var isPreparing = false
  @State private var isTakingPhoto = false

  var body: some View {
    Section {
      if form.attachedCount > 0 {
        Text(
          form.attachedCount == 1
            ? "1 photo déjà enregistrée" : "\(form.attachedCount) photos déjà enregistrées"
        )
        .foregroundStyle(Color(.inkMuted))
      }
      ForEach(form.photos) { photo in
        PhotoRow(photo: photo) { form.remove(photo) }
      }
      if isPreparing {
        ProgressView("Préparation")
      } else if form.remainingPhotos > 0 {
        if UIImagePickerController.isSourceTypeAvailable(.camera) {
          Button("Prendre une photo", systemImage: "camera") { isTakingPhoto = true }
        }
        PhotosPicker(
          selection: $picked, maxSelectionCount: form.remainingPhotos, matching: .images
        ) {
          Label("Choisir des photos", systemImage: "photo.on.rectangle")
        }
      }
    } header: {
      Text("Photos")
    } footer: {
      Text("Facultatif : la plaque signalétique, le message d'erreur.")
    }
    .onChange(of: picked) { _, items in
      guard !items.isEmpty else { return }
      picked = []
      Task { await add(items) }
    }
    .fullScreenCover(isPresented: $isTakingPhoto) {
      Camera { image in
        isTakingPhoto = false
        guard let image else { return }
        Task { await add(image.jpegData(compressionQuality: 1)) }
      }
      .ignoresSafeArea()
    }
  }

  private func add(_ items: [PhotosPickerItem]) async {
    for item in items { await add(try? await item.loadTransferable(type: Data.self)) }
  }

  private func add(_ data: Data?) async {
    isPreparing = true
    defer { isPreparing = false }
    guard let data, let photo = await reducedPhoto(data) else {
      form.reportUnreadablePhoto()
      return
    }
    form.add(photo: photo)
  }
}

private struct PhotoRow: View {
  let photo: UploadedFile
  let remove: @MainActor () -> Void

  var body: some View {
    HStack {
      PhotoThumbnail(photo: photo, side: 56)
      Text("Photo")
      Spacer()
      Button("Retirer cette photo", systemImage: "xmark", action: remove)
        .labelStyle(.iconOnly)
        .buttonStyle(.borderless)
        .tint(Color(.ink))
        .frame(minWidth: 44, minHeight: 44)
    }
  }
}

/// Photo choisie, pas encore envoyée.
struct PhotoThumbnail: View {
  let photo: UploadedFile
  let side: CGFloat
  @State private var thumbnail: UIImage?

  var body: some View {
    Group {
      if let thumbnail {
        Image(uiImage: thumbnail)
          .resizable()
          .scaledToFill()
      } else {
        Color(.ink).opacity(0.08)
      }
    }
    .frame(width: side, height: side)
    .clipShape(.rect(cornerRadius: 8))
    .accessibilityHidden(true)
    .task(id: photo.id) {
      thumbnail = await UIImage(data: photo.data)?
        .byPreparingThumbnail(ofSize: CGSize(width: side * 3, height: side * 3))
    }
  }
}

/// Photo prête à l'envoi : 3 000 points au plus de côté, JPEG à 90 %, comme sur le site. La position GPS et les autres
/// informations de l'appareil n'y sont pas recopiées. `nil` si l'image est illisible.
func reducedPhoto(_ data: Data) async -> Data? {
  await Task.detached { () -> Data? in
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: 3000,
    ]
    let output = NSMutableData()
    guard let source = CGImageSourceCreateWithData(data as CFData, nil),
      let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
      let destination = CGImageDestinationCreateWithData(
        output, UTType.jpeg.identifier as CFString, 1, nil)
    else { return nil }
    let quality = [kCGImageDestinationLossyCompressionQuality: 0.9]
    CGImageDestinationAddImage(destination, image, quality as CFDictionary)
    return CGImageDestinationFinalize(destination) ? output as Data : nil
  }.value
}

/// Appareil photo du système. SwiftUI n'en propose pas.
struct Camera: UIViewControllerRepresentable {
  /// `nil` si la personne renonce
  let onFinish: @MainActor (UIImage?) -> Void

  func makeUIViewController(context: Context) -> UIImagePickerController {
    let controller = UIImagePickerController()
    controller.sourceType = .camera
    controller.delegate = context.coordinator
    return controller
  }

  func updateUIViewController(_ controller: UIImagePickerController, context: Context) {}

  func makeCoordinator() -> Coordinator { Coordinator(onFinish: onFinish) }

  final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate
  {
    private let onFinish: @MainActor (UIImage?) -> Void

    init(onFinish: @escaping @MainActor (UIImage?) -> Void) { self.onFinish = onFinish }

    func imagePickerController(
      _ picker: UIImagePickerController,
      didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
    ) {
      onFinish(info[.originalImage] as? UIImage)
    }

    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { onFinish(nil) }
  }
}
